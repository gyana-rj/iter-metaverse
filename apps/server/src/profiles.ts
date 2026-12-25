import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  CHALLENGE_COINS, DAILY_COINS, HOSTELS, ITEMS, LEAGUE_TOP, MOST_A_DAY, PASS_REASONS, XP, academicSession, canWear, challengesFor, istDay, istWeek, levelOf,
  type Board, type Feat, type Goods, type ItemId, type LapRecord, type Look, type Pass, type Profile, type Progress,
} from '@iter/shared';

type Hostel = Profile['hostel'];
interface Career {
  name: string; hostel: Hostel; xp: number; goals: number; wins: number; relics: number; bestLap: number | null; look: Look;
  /** League points earned in `week`. Older weeks count as zero. */
  week: number; points: number;
  day: number; today: Partial<Record<Feat, number>>;
  /** Light the Way. Missing in files from before the woods. */
  lights?: number; solo?: number; group?: number;
  /** Hunts survived. */
  hunts?: number;
  /** The last academic session they paid their pretend fees for. */
  fees?: string;
}
/** Campus Coins and what they bought. Coins and goods sit in one object that is saved in one go, so neither can be lost without the other. */
export interface Purse { coins: number; own: ItemId[]; /** What they held when last seen. */ goods?: Goods; /** Their seat in a college bus when last seen, and on which campus day. */ seat?: { bus: 0 | 1; seat: number; day: number; room: string }; /** The last day they got their coins, and how many of that day's challenges were paid for. */ day: number; paid: number }
export const SAVE_EVERY = 5_000;
const TOP = 10;

/** The server only ever keeps this, never the token itself. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

const count = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
function isCareer(c: Partial<Career> | null): c is Career {
  return !!c && typeof c === 'object' && typeof c.name === 'string' && HOSTELS.includes(c.hostel as Hostel)
    && [c.xp, c.goals, c.wins, c.relics, c.week, c.points, c.day].every(count) && (c.bestLap === null || count(c.bestLap))
    && !!c.today && typeof c.today === 'object' && !!c.look && typeof c.look === 'object' && [c.lights, c.solo, c.group, c.hunts].every((n) => n === undefined || count(n)) && (c.fees === undefined || typeof c.fees === 'string');
}
const isPass = (p: Partial<Pass & { day: number }> | null): p is Pass & { day: number } => !!p && (p.card === 'college' || p.card === 'visitor') && count(p.day) && (p.reason === undefined || Object.hasOwn(PASS_REASONS, p.reason));
const isItem = (i: unknown): i is ItemId => typeof i === 'string' && Object.hasOwn(ITEMS, i);
const isPurse = (p: Partial<Purse> | null): p is Purse => !!p && [p.coins, p.day, p.paid].every(count) && Array.isArray(p.own) && p.own.every(isItem) && (p.goods === undefined || (!!p.goods && isItem(p.goods.item) && (p.goods.left === undefined || count(p.goods.left)))) && (p.seat === undefined || (!!p.seat && (p.seat.bus === 0 || p.seat.bus === 1) && count(p.seat.seat) && count(p.seat.day)));
const isRecord = (r: Partial<LapRecord> | null | undefined): r is LapRecord => !!r && typeof r.name === 'string' && count(r.ms) && Array.isArray(r.ghost);

/** Everyone's progress, by hashed token. Wall-clock time is passed in, because days and weeks matter here. */
export class Profiles {
  record: LapRecord | null = null;
  /** The leaderboard changed since someone last looked. */
  boardDirty = false;
  private careers = new Map<string, Career>();
  /** Who has shown a card at the gate, and on which day. Yesterday's are dropped on saving. */
  private passes = new Map<string, Pass & { day: number }>();
  private purses = new Map<string, Purse>();
  private timer: NodeJS.Timeout | undefined;
  private file: string | undefined;

  constructor(file?: string) {
    this.file = file;
    if (!file || !existsSync(file)) return;
    try {
      const data = JSON.parse(readFileSync(file, 'utf8')) as { record?: LapRecord; players?: Record<string, Career>; passes?: Record<string, Pass & { day: number }>; purses?: Record<string, Purse> } | null;
      for (const [key, c] of Object.entries(data!.players!)) if (isCareer(c)) this.careers.set(key, c);
      for (const [key, p] of Object.entries(data!.passes ?? {})) if (isPass(p)) this.passes.set(key, p);
      for (const [key, p] of Object.entries(data!.purses ?? {})) if (isPurse(p)) this.purses.set(key, p);
      if (isRecord(data!.record)) this.record = data!.record;
    } catch (e) {
      // Start empty, but keep the damaged file: the next save would overwrite what might be repaired by hand.
      console.warn(`Setting aside damaged ${file}:`, e);
      try { renameSync(file, `${file}.bad`); } catch { /* read-only disk: nothing can be overwritten either */ }
    }
  }

  /** Looks a player up when they join. A hostel that already has points from them this week stays theirs until Monday. */
  join(key: string, p: { name: string; hostel: Hostel }, now: number): { level: number; look: Look; hostel: Hostel; lights: number; fees: boolean; survivor?: number } {
    const c = this.careers.get(key);
    if (!c) return { level: 1, look: {}, hostel: p.hostel, lights: 0, fees: false };
    const hostel = this.points(c, now) > 0 ? c.hostel : p.hostel, level = levelOf(c.xp);
    if (c.name !== p.name || c.hostel !== hostel) {
      Object.assign(c, { name: p.name, hostel });
      this.touch();
    }
    const lights = c.lights ?? 0;
    return { level, look: canWear(c.look, level, lights, this.purses.get(key)?.own) ? c.look : {}, hostel, lights, fees: c.fees === academicSession(now), ...(c.day === istDay(now) && c.today.light && { survivor: c.day }) };
  }

  /** Today's card, if they have shown one since midnight in India. */
  passOf(key: string, now: number): Pass | undefined {
    const p = this.passes.get(key);
    return p?.day === istDay(now) ? { card: p.card, ...(p.reason && { reason: p.reason }) } : undefined;
  }
  letIn(key: string, pass: Pass, now: number) {
    this.passes.set(key, { ...pass, day: istDay(now) });
    this.save();
  }

  /** Adds XP for something the server saw happen. `lapMs` goes with a lap, which may also be a personal best. */
  award(key: string, p: { name: string; hostel: Hostel }, feat: Feat, now: number, lapMs?: number) {
    const c = this.careers.get(key) ?? this.create(key, p), before = levelOf(c.xp), week = istWeek(now), day = istDay(now);
    if (c.week !== week) Object.assign(c, { week, points: 0, hostel: p.hostel });
    if (c.day !== day) Object.assign(c, { day, today: {} });
    if ((c.today[feat] ?? 0) >= (MOST_A_DAY[feat] ?? Infinity)) return { level: before, levelUp: false };
    let xp: number = XP[feat];
    if (feat === 'fees') { if (c.fees === academicSession(now)) xp = 0; else c.fees = academicSession(now); }
    if (feat === 'goal') c.goals++;
    if (feat === 'win') c.wins++;
    if (feat === 'relic') c.relics++;
    if (lapMs !== undefined && (c.bestLap === null || lapMs < c.bestLap)) {
      c.bestLap = lapMs;
      xp += XP.best;
    }
    c.today[feat] = (c.today[feat] ?? 0) + 1;
    c.xp += xp;
    c.points += xp;
    this.touch();
    const level = levelOf(c.xp);
    return { level, levelUp: level > before };
  }

  /** All five lanterns lit, after the award. True the first time ever. */
  lit(key: string, ms: number, group: boolean): boolean {
    const c = this.careers.get(key)!, kind = group ? 'group' : 'solo';
    c.lights = (c.lights ?? 0) + 1;
    c[kind] = Math.min(c[kind] ?? Infinity, ms);
    this.touch();
    return c.lights === 1;
  }

  /** Got away from a hunter. Counted after the award, which may be used up for today. */
  survived(key: string) {
    const c = this.careers.get(key)!;
    c.hunts = (c.hunts ?? 0) + 1;
    this.touch();
  }

  /** Someone's purse, with today's coins in it. `who` is `#id` for a visitor nobody can recognise again. */
  purse(who: string, now: number): Purse {
    const p = this.purses.get(who) ?? { coins: 0, own: [], day: 0, paid: 0 }, day = istDay(now);
    this.purses.set(who, p);
    if (p.day < day) { Object.assign(p, { coins: p.coins + DAILY_COINS, day, paid: 0 }); this.save(); }
    return p;
  }
  /** Something in a purse was changed. */
  spent() { this.save(); }
  forget(who: string) { this.purses.delete(who); }
  /** Coins for daily challenges finished since the last time, and how many that was. */
  challengeCoins(key: string, now: number): number {
    const p = this.purse(key, now), done = this.progress(key, now).today.filter((c) => c.done >= c.need).length, more = Math.max(0, done - p.paid) * CHALLENGE_COINS;
    if (more) { p.coins += more; p.paid = done; this.save(); }
    return more;
  }

  wear(key: string, p: { name: string; hostel: Hostel }, look: Look) {
    const c = this.careers.get(key) ?? this.create(key, p); // someone may buy sunglasses before they earn anything
    c.look = look;
    this.touch();
  }

  setRecord(record: LapRecord) {
    this.record = record;
    this.touch();
  }

  progress(key: string, now: number): Progress {
    const c = this.careers.get(key), today = c?.day === istDay(now) ? c.today : {};
    return {
      xp: c?.xp ?? 0, level: levelOf(c?.xp ?? 0), goals: c?.goals ?? 0, wins: c?.wins ?? 0, relics: c?.relics ?? 0, bestLap: c?.bestLap ?? null, look: c?.look ?? {}, lights: c?.lights ?? 0, hunts: c?.hunts ?? 0,
      today: challengesFor(istDay(now)).map(({ feat, need, text }) => ({ text, need, done: Math.min(need, today[feat] ?? 0) })),
    };
  }

  board(now: number): Board {
    const all = [...this.careers.values()];
    const hostels = HOSTELS.map((hostel) => {
      const scores = all.filter((c) => c.hostel === hostel).map((c) => this.points(c, now)).filter((n) => n > 0).sort((a, b) => b - a);
      return { hostel, players: scores.length, points: Math.round((scores.slice(0, LEAGUE_TOP).reduce((s, n) => s + n, 0) / LEAGUE_TOP) * 10) / 10 };
    });
    const times = (kind: 'solo' | 'group') => all.filter((c) => c[kind] !== undefined).sort((a, b) => a[kind]! - b[kind]!).slice(0, TOP).map((c) => ({ name: c.name, hostel: c.hostel, ms: c[kind]! }));
    return {
      solo: times('solo'), group: times('group'),
      laps: all.filter((c) => c.bestLap !== null).sort((a, b) => a.bestLap! - b.bestLap!).slice(0, TOP).map((c) => ({ name: c.name, hostel: c.hostel, ms: c.bestLap! })),
      scorers: all.filter((c) => c.goals > 0).sort((a, b) => b.goals - a.goals).slice(0, TOP).map((c) => ({ name: c.name, hostel: c.hostel, goals: c.goals })),
      hostels: hostels.filter((h) => h.points > 0).sort((a, b) => b.points - a.points),
    };
  }

  /** Written beside the real file and swapped in, like the notices. */
  flush() {
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    const today = istDay(Date.now());
    for (const [key, p] of this.passes) if (p.day < today) this.passes.delete(key);
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      // shortcut: one file, rewritten whole. Move to SQLite past roughly ten thousand players.
      writeFileSync(`${this.file}.tmp`, JSON.stringify({ record: this.record, players: Object.fromEntries(this.careers), passes: Object.fromEntries(this.passes), purses: Object.fromEntries([...this.purses].filter(([who]) => !who.startsWith('#'))) }));
      renameSync(`${this.file}.tmp`, this.file);
    } catch (e) {
      console.warn(`Could not save ${this.file}:`, e);
    }
  }

  private points(c: Career, now: number) { return c.week === istWeek(now) ? c.points : 0; }
  private create(key: string, { name, hostel }: { name: string; hostel: Hostel }): Career {
    const c: Career = { name, hostel, xp: 0, goals: 0, wins: 0, relics: 0, bestLap: null, look: {}, week: 0, points: 0, day: 0, today: {} };
    this.careers.set(key, c);
    return c;
  }
  private touch() {
    this.boardDirty = true;
    this.save();
  }
  private save() {
    this.timer ??= setTimeout(() => this.flush(), SAVE_EVERY);
  }
}
