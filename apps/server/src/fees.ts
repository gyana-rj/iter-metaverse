import { LANES, PLACES, SLIP_DESK, STAMP_MS, inFeeHall, placeAt, toHall, type FeeLines, type ServerMessage } from '@iter/shared';

export interface Payer { id: number; x: number; z: number; woods: boolean; pass?: { card: string } | undefined }
export type Fee = Extract<ServerMessage, { t: 'fee' }>['e'];
/** `at` is when they joined, `front` when they reached the counter, `stamp` when the clerk will be done, `off` since when they are away from their place, `ahead` since when they stand too far forward. */
interface Member { id: number; at: number; front?: number; stamp?: number; off?: number; ahead?: number; /** Has stood in their place. */ there?: true }

/** Students from the campus who are not players: this many wait when no player does. */
const REGULARS = 9, ARRIVE_EVERY = 2_600, REGULAR_MS = 5_000, /** With no player waiting behind them. */ UNHURRIED_MS = 8_000;
/** Regulars who stay in front of a new player; the rest let them pass. */
const KEEP = 2;
/** At the counter without giving the slip. */
export const IDLE_MS = 15_000;
/** Whoever has waited this long is served where they stand, so that with the stamping nobody waits longer than 45 seconds. */
export const COME_ROUND_MS = 45_000 - STAMP_MS;
const AWAY = 3, AWAY_MS = 4_000, WALK_UP_MS = 14_000, AHEAD = 1.2, AHEAD_MS = 800, SEEN = 45;
const FIRST_ID = -1001, IDS = 60;

/** The lines at the Fee Counter. The order is decided here and nowhere else. */
export class FeeHall {
  lines: Member[][] = LANES.map(() => []);
  /** Something people nearby should be told. */
  changed = false;
  private slips = new Set<number>();
  private token = [11, 24, 37];
  private nextId = 0;
  private arriveAt = 0;
  private open = false;

  /** Someone close enough to see the lines. */
  static near(p: Payer) { if (p.woods) return false; const { u, v } = toHall(p.x, p.z); return Math.hypot(u, v - 5) < SEEN; }
  state(): FeeLines { return { lines: this.lines.map((l) => l.map((m) => m.id)), busy: this.lines.flatMap((l) => l.filter((m) => m.stamp !== undefined).map((m) => m.id)), token: [...this.token] }; }

  act(p: Payer, act: 'slip' | 'join' | 'leave' | 'pay', now: number): Fee | undefined {
    if (p.woods || !inFeeHall(p.x, p.z)) return;
    const { u, v } = toHall(p.x, p.z);
    if (act === 'leave') return this.remove(p.id) ? 'gone' : undefined; // the slip stays theirs
    if (p.pass?.card !== 'college') return 'visitor';
    if (act === 'slip') {
      if (Math.hypot(u - SLIP_DESK.u, v - SLIP_DESK.v) > 3) return;
      this.slips.add(p.id);
      return 'slip';
    }
    if (!this.slips.has(p.id)) return 'no-slip';
    const line = this.lineOf(p.id);
    if (act === 'join') return line ? undefined : this.join(p.id, u, now) ? 'joined' : 'full';
    if (!line) return this.join(p.id, u, now, true) ? 'cut' : 'full';
    const m = line[0]!, at = placeAt(this.lines.indexOf(line), 0);
    if (m.id !== p.id) return this.toBack(p.id, now), 'cut';
    if (m.stamp !== undefined || Math.hypot(u - at.u, v - at.v) > 1.5) return;
    m.stamp = now + STAMP_MS;
    this.changed = true;
    return 'stamping';
  }

  tick(now: number, players: ReadonlyMap<number, Payer>): { id: number; e: Fee }[] {
    const out: { id: number; e: Fee }[] = [], tell = (id: number, e: Fee) => { if (id > 0) out.push({ id, e }); };
    if (![...players.values()].some(FeeHall.near)) {
      // Nobody sees it, so it costs nothing and starts afresh for whoever comes next.
      if (this.open) { this.open = false; this.slips.clear(); this.lines = LANES.map(() => []); }
      return out;
    }
    if (!this.open) {
      this.open = this.changed = true;
      for (let i = 0; i < REGULARS; i++) this.lines[i % LANES.length]!.push({ id: this.regular(), at: now });
    }
    for (const id of this.slips) if (!players.has(id)) this.slips.delete(id);
    this.lines.forEach((line, lane) => {
      // A player joining behind a slow one speeds them up.
      if (line[0]?.stamp !== undefined && line[0].id < 0 && line.some((o) => o.id > 0)) line[0].stamp = Math.min(line[0].stamp, now + REGULAR_MS);
      for (const m of [...line]) {
        const p = players.get(m.id);
        if (m.id > 0 && (!p || p.woods)) { this.remove(m.id); continue; }
        if (m.stamp !== undefined && now >= m.stamp) {
          this.token[lane] = (this.token[lane]! % 99) + 1;
          this.remove(m.id);
          this.slips.delete(m.id);
          tell(m.id, 'receipt');
          continue;
        }
        if (line[0] === m) m.front ??= now;
        if (!p) { // a regular
          if (line[0] === m && m.stamp === undefined && now - m.front! > 1_500) { m.stamp = now + (line.some((o) => o.id > 0) ? REGULAR_MS : UNHURRIED_MS) - 1_500; this.changed = true; }
          continue;
        }
        const n = line.indexOf(m), at = placeAt(lane, n), { u, v } = toHall(p.x, p.z), away = Math.hypot(u - at.u, v - at.v);
        if (away < 1) m.there = true;
        m.off = away > AWAY ? m.off ?? now : undefined;
        if (m.off !== undefined && now - m.off > (m.there ? AWAY_MS : WALK_UP_MS)) { this.remove(m.id); tell(m.id, 'gone'); continue; }
        if (m.stamp !== undefined) continue;
        m.ahead = n > 0 && v > at.v + AHEAD && LANES.some((l) => Math.abs(u - l) < 1.2) ? m.ahead ?? now : undefined;
        if (m.ahead !== undefined && now - m.ahead > AHEAD_MS) { this.toBack(m.id, now); tell(m.id, 'cut'); continue; }
        if (m.front !== undefined && now - m.front >= IDLE_MS) { this.remove(m.id); tell(m.id, 'late'); continue; }
        if (now - m.at >= COME_ROUND_MS) { m.stamp = now + STAMP_MS; this.changed = true; tell(m.id, 'stamping'); }
      }
    });
    if (now >= this.arriveAt) {
      this.arriveAt = now + ARRIVE_EVERY;
      const all = this.lines.flat(), people = all.filter((m) => m.id > 0).length, line = this.lines.reduce((a, l) => (l.length < a.length ? l : a));
      if (all.length - people < REGULARS - people && line.length < PLACES - 1) { line.push({ id: this.regular(), at: now }); this.changed = true; }
    }
    return out;
  }

  private lineOf(id: number) { return this.lines.find((l) => l.some((m) => m.id === id)); }
  private regular() {
    do this.nextId = (this.nextId + 1) % IDS; while (this.lineOf(FIRST_ID - this.nextId));
    return FIRST_ID - this.nextId;
  }
  private remove(id: number): boolean {
    const line = this.lineOf(id);
    if (!line) return false;
    line.splice(line.findIndex((m) => m.id === id), 1);
    return (this.changed = true);
  }
  /** Into the line with the fewest players. `last` is for someone who tried to skip: behind the regulars too. */
  private join(id: number, u: number, now: number, last = false): boolean {
    const players = (l: Member[]) => l.filter((m) => m.id > 0).length;
    const to = this.lines.map((l, i) => ({ l, i })).filter(({ l }) => players(l) < PLACES)
      .sort((a, b) => players(a.l) - players(b.l) || a.l.length - b.l.length || Math.abs(LANES[a.i]! - u) - Math.abs(LANES[b.i]! - u))[0]?.l;
    if (!to) return false;
    const n = last ? Math.min(to.length, PLACES - 1) : Math.max(to.findLastIndex((m) => m.id > 0) + 1, Math.min(KEEP, to.length));
    to.splice(n, 0, { id, at: now });
    // Whoever no longer fits is a regular, unless players fill the whole line; then the last regular gives up their place.
    while (to.length > PLACES) to.splice(to.findLastIndex((m) => m.id < 0), 1);
    return (this.changed = true);
  }
  private toBack(id: number, now: number) {
    const line = this.lineOf(id)!;
    this.remove(id);
    line.push({ id, at: now, there: true });
    this.changed = true;
  }
}
