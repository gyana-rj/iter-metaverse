import { HUT, PINE_HALL, SCARES, TREES, WOODS_GATE, canLurk, inHall, lineDistance, mayScare, type Scare } from '@iter/shared';

export type Phase = 'calm' | 'uneasy' | 'dread' | 'peak' | 'relief';
export interface Guest { id: number; x: number; z: number; /** Way they look. */ gaze: number; lantern: boolean; /** Calm mode: nothing ever happens to them. */ calm: boolean; /** In a circle where nobody can be caught. */ safe?: { x: number; z: number; r: number } | undefined }
export const FEAR = {
  /** Nothing in the first part of a visit. */ quiet: 90_000,
  /** Least time between two events. */ gap: 25_000,
  relief: 120_000, hush: 3_000,
  /** The Watcher: closest it stands in a glimpse, at the peak, and when it has you. */ far: 25, close: 13, reach: 4.4, // the camera floats 4 m behind you, so any nearer it would always be in view
};
/** Seconds until the next event, by phase. */
const WAIT: Partial<Record<Phase, readonly [number, number]>> = { uneasy: [42, 70], dread: [27, 44] };
/** How far the shared ones are seen or heard. */
const NEAR = 60;
/** Half of what someone can see, with some to spare, and how far through the fog. */
const HALF_VIEW = 0.95, SIGHT = 46;

interface Visit { since: number; tension: number; phase: Phase; phaseSince: number; last: number; next: number; used: Set<Scare>; closeDone: boolean; /** The peak that is going on now had its close moment. */ met: boolean; peakAt: number }
export interface Watcher { x: number; z: number; yaw: number; target: number; close: boolean; until: number; seen: boolean }
export type FearOut =
  | { e: 'scare'; to: number[]; kind: Scare; x: number; z: number }
  | { e: 'hush'; to: number[]; ms: number }
  | { e: 'woken'; id: number };

const { atan2, cos, hypot, sin, max, min } = Math;
const pick = <T>(list: readonly T[], rnd: () => number) => list[Math.floor(rnd() * list.length)];

/** No tree stands in the way: a glimpse that nobody can have is no scare. */
const inSight = (a: { x: number; z: number }, b: { x: number; z: number }) => TREES.every((t) => lineDistance(t.x, t.z, [[a.x, a.z], [b.x, b.z]]) > (t.kind.startsWith('spruce') ? 2.2 : 0.9)); // spruces have branches down to the ground

/** Whether anyone could be looking at a spot. The camera floats a few metres behind the player. */
export const watched = (at: { x: number; z: number }, all: readonly Guest[]) => all.some((o) => {
  const dx = at.x - (o.x - sin(o.gaze) * 4), dz = at.z - (o.z - cos(o.gaze) * 4), d = hypot(dx, dz);
  return d < SIGHT && (d < 1.5 || cos(atan2(dx, dz) - o.gaze) > cos(HALF_VIEW));
});

/** Decides what happens to whom, and when. Pure: time and chance are passed in. */
export class FearDirector {
  watcher: Watcher | null = null;
  private visits = new Map<number, Visit>();
  private rnd: () => number;
  constructor(rnd: () => number = Math.random) { this.rnd = rnd; }

  visit(id: number): Readonly<Visit> | undefined { return this.visits.get(id); }
  /** Each lantern that is lit makes things worse for everyone. */
  lit() { for (const v of this.visits.values()) v.tension = min(1, v.tension + 0.08); }

  /** `hunted` while a hunter is about: then nothing else happens. */
  tick(now: number, dt: number, guests: readonly Guest[], hunted = false): FearOut[] {
    const brave = guests.filter((g) => !g.calm), out: FearOut[] = [];
    for (const id of this.visits.keys()) if (!brave.some((g) => g.id === id)) this.visits.delete(id);
    for (const g of brave) {
      let v = this.visits.get(g.id);
      if (!v) this.visits.set(g.id, (v = { since: now, tension: 0, phase: 'calm', phaseSince: now, last: -Infinity, next: 0, used: new Set(), closeDone: false, met: false, peakAt: 0 }));
      this.feel(v, g, guests, now, dt);
    }
    if (!hunted) for (const g of brave) this.act(this.visits.get(g.id)!, g, brave, now, out);
    this.lurk(brave, now, dt, out);
    return out;
  }

  private feel(v: Visit, g: Guest, all: readonly Guest[], now: number, dt: number) {
    const company = all.some((o) => o.id !== g.id && hypot(o.x - g.x, o.z - g.z) < 12), home = hypot(g.x - HUT.x, g.z - HUT.z) < 11 || !mayScare(g.x, g.z), far = min(1, hypot(g.x - WOODS_GATE.x, g.z - WOODS_GATE.z) / 130);
    let rate = 0.0021 + far * 0.0009 + (g.lantern ? 0 : 0.0028) + (company ? -0.0011 : 0.0009);
    if (home) rate = -0.012;
    if (v.phase === 'relief') rate = -0.0035;
    if (v.phase !== 'peak') v.tension = max(0, min(1, v.tension + rate * dt));
    const to: Phase = v.phase === 'peak' ? 'peak' : v.phase === 'relief' && now - v.phaseSince < FEAR.relief ? 'relief' : v.tension < 0.24 ? 'calm' : v.tension < 0.52 ? 'uneasy' : v.tension < 0.86 ? 'dread' : 'peak';
    if (to === v.phase) return;
    // A peak also has to wait for the quiet start and for the gap after the last event, silence included.
    if (to === 'peak' && (now - v.since < FEAR.quiet || now + FEAR.hush - v.last < FEAR.gap)) return;
    this.turn(v, to, now);
  }
  private turn(v: Visit, phase: Phase, now: number) {
    Object.assign(v, { phase, phaseSince: now, peakAt: 0, met: false });
    const w = WAIT[phase];
    if (w) v.next = max(v.next, now + (w[0] * 0.4 + this.rnd() * 8) * 1000);
  }

  private act(v: Visit, g: Guest, brave: readonly Guest[], now: number, out: FearOut[]) {
    // The camp is safe: nothing starts there, and a peak that someone carries in ends there.
    if (!mayScare(g.x, g.z)) { if (v.phase === 'peak') this.relief(v, now); return; }
    const near = brave.filter((o) => mayScare(o.x, o.z) && hypot(o.x - g.x, o.z - g.z) < NEAR);
    if (v.phase === 'peak') {
      if (!v.peakAt) {
        // Everything falls silent first, for everyone close enough to share it.
        v.peakAt = now + FEAR.hush;
        out.push({ e: 'hush', to: [g.id], ms: FEAR.hush });
        return;
      }
      if (now < v.peakAt || (this.watcher?.close && this.watcher.target === g.id)) return; // it is still coming
      if (v.met) return this.relief(v, now);
      if (now - v.phaseSince > 60_000) return this.relief(v, now); // nothing would fit here
      if (!v.closeDone && !this.watcher) {
        const at = this.behind(g, brave, FEAR.close, FEAR.close + 5);
        if (!at) return;
        this.watcher = { ...at, yaw: atan2(g.x - at.x, g.z - at.z), target: g.id, close: true, until: now + 22_000, seen: false };
        Object.assign(v, { closeDone: true, met: true, last: now });
        return;
      }
      const kind = this.choose(v, g, near, now, ['tree', 'bell', 'lamps', 'call', 'birds', 'breath']);
      if (kind) this.fire(kind, g, near, now, out);
      return this.relief(v, now);
    }
    if ((v.phase !== 'uneasy' && v.phase !== 'dread') || now < v.next || now - v.since < FEAR.quiet || now - v.last < FEAR.gap) return;
    const soft: Scare[] = ['twig', 'steps', 'knock', 'call', 'whistle', 'dim', 'birds', 'lamps', 'deer', 'shape', 'prints', 'tree'];
    const kind = this.choose(v, g, near, now, v.phase === 'uneasy' ? soft : (Object.keys(SCARES) as Scare[]));
    if (kind) this.fire(kind, g, near, now, out);
    else v.next = now + 3000; // look again after a few more steps
  }
  private relief(v: Visit, now: number) { v.tension = 0.5; this.turn(v, 'relief', now); }

  /** One that this player has not had, that fits the place, and, if shared, that suits everyone who would notice. */
  private choose(v: Visit, g: Guest, near: readonly Guest[], now: number, from: readonly Scare[]): Scare | undefined {
    // Only once all of them have happened may one come again.
    if (v.used.size === Object.keys(SCARES).length) v.used.clear();
    const together = near.every((o) => { const u = this.visits.get(o.id)!; return now - u.since >= FEAR.quiet && now - u.last >= FEAR.gap && u.phase !== 'relief' && u.phase !== 'peak' || o.id === g.id; });
    const can = from.filter((k) => !v.used.has(k) && this.fits(k, g) && (!SCARES[k] || (together && near.every((o) => !this.visits.get(o.id)!.used.has(k)))));
    // Some only fit one place. When you are there they go first, or they would hardly ever happen.
    const here = can.filter((k) => k === 'tree' || k === 'prints' || k === 'deer');
    return pick(here.length && this.rnd() < 0.7 ? here : can, this.rnd);
  }
  private fits(k: Scare, g: Guest) {
    if (k === 'tree') return inHall(g.x, g.z) && hypot(g.x - PINE_HALL.x, g.z - PINE_HALL.z) < 34;
    if (k === 'prints') { const d = hypot(g.x - HUT.x, g.z - HUT.z); return d > 4 && d < 20; }
    if (k === 'deer') return this.herdNear(g);
    if (k === 'shape') return !this.watcher;
    if (k === 'shadow' || k === 'dim') return g.lantern;
    return true;
  }
  /** Set by the room, which knows the animals. */
  herdNear: (g: Guest) => boolean = () => false;

  private fire(kind: Scare, g: Guest, near: readonly Guest[], now: number, out: FearOut[]) {
    const to = SCARES[kind] ? [...near] : [g];
    let at = { x: g.x - sin(g.gaze) * 6 + (this.rnd() - 0.5) * 5, z: g.z - cos(g.gaze) * 6 + (this.rnd() - 0.5) * 5 }; // behind them
    if (kind === 'call' || kind === 'birds' || kind === 'deer') { const w = g.gaze + (this.rnd() - 0.5) * 1.4, d = kind === 'call' ? 42 : 17; at = { x: g.x + sin(w) * d, z: g.z + cos(w) * d }; }
    if (kind === 'shape') {
      const spot = this.ahead(g, near);
      if (!spot) { this.visits.get(g.id)!.next = now + 3000; return; }
      this.watcher = { ...spot, yaw: atan2(g.x - spot.x, g.z - spot.z), target: g.id, close: false, until: now + 26_000, seen: false };
      at = spot;
    }
    if (!mayScare(at.x, at.z)) { this.visits.get(g.id)!.next = now + 3000; return; }
    for (const o of to) {
      const u = this.visits.get(o.id)!, w = WAIT[u.phase] ?? [30, 50];
      u.used.add(kind);
      u.last = now;
      u.next = now + (w[0] + this.rnd() * (w[1] - w[0])) * 1000;
    }
    out.push({ e: 'scare', to: to.map((o) => o.id), kind, ...at });
  }

  /** Between the trunks in front, far enough to be only a shape. */
  private ahead(g: Guest, all: readonly Guest[]) {
    for (let i = 0; i < 40; i++) {
      const w = g.gaze + (this.rnd() - 0.5) * 1.1, d = FEAR.far + 1 + this.rnd() * 7, at = { x: g.x + sin(w) * d, z: g.z + cos(w) * d };
      if (canLurk(at.x, at.z) && all.every((o) => hypot(o.x - at.x, o.z - at.z) >= FEAR.far) && inSight({ x: g.x - sin(g.gaze) * 4, z: g.z - cos(g.gaze) * 4 }, at)) return at; // from the camera behind them
    }
    return undefined;
  }
  /** Out of everyone's sight, between two distances. */
  private behind(g: Guest, all: readonly Guest[], from: number, to: number) {
    for (let i = 0; i < 60; i++) {
      const w = g.gaze + Math.PI + (this.rnd() - 0.5) * 2.2, d = from + this.rnd() * (to - from), at = { x: g.x + sin(w) * d, z: g.z + cos(w) * d };
      if (canLurk(at.x, at.z) && !this.watched(at, all) && all.every((o) => hypot(o.x - at.x, o.z - at.z) >= from)) return at;
    }
    return undefined;
  }
  watched = watched;

  /** The Watcher only ever moves while nobody looks, never stands on the path, and goes when its time is up. */
  private lurk(brave: readonly Guest[], now: number, dt: number, out: FearOut[]) {
    const w = this.watcher;
    if (!w) return;
    const prey = brave.find((g) => g.id === w.target), looked = this.watched(w, brave);
    if (looked) w.seen = true;
    if (!prey || prey.safe || !mayScare(prey.x, prey.z) || (now > w.until && (!looked || now > w.until + 15_000)) || (!w.close && w.seen && !looked)) { this.watcher = null; return; }
    const d = hypot(prey.x - w.x, prey.z - w.z);
    if (w.close && d < FEAR.reach) {
      this.watcher = null;
      this.visits.delete(prey.id); // whoever goes back in starts a new visit
      out.push({ e: 'woken', id: prey.id });
      return;
    }
    if (looked || !w.close) return;
    if (d > 38) { this.watcher = null; return; }
    const pace = 3 * dt /* quicker than a walk, slower than a run */, want = atan2(prey.x - w.x, prey.z - w.z);
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
      const x = w.x + sin(want + turn) * pace, z = w.z + cos(want + turn) * pace;
      if (!canLurk(x, z) || this.watched({ x, z }, brave)) continue;
      Object.assign(w, { x, z, yaw: want });
      return;
    }
  }
}
