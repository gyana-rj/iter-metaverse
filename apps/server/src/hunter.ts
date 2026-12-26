import { CAMP, GUARD, HUNTERS, HUNTER_MOVES, LEAP, bluffAt, leapAt, mayScare, type HunterMove, type HunterRow } from '@iter/shared';
import { watched, type Guest } from './fear.ts';
import { clear, findPath, mayStand, type Spot } from './nav.ts';

export interface Prey extends Guest { /** Metres a second. */ speed: number; /** Carries a burning torch. */ torch: boolean; /** In a menu, typing, or away. */ busy: boolean; /** The Guardian is near enough to save them. */ guarded?: boolean }
export const HUNT = {
  /** Nothing this soon after coming in or leaving the camp, nor this soon after being caught. */ quiet: 45_000, mercy: 120_000,
  /** Seconds of full danger until a hunt. Deep in the woods danger is nearly full. */ patience: 190,
  /** Nothing ever appears nearer than this. */ least: 18,
  warn: 8_000, stalk: [20_000, 30_000] as const, chase: 40_000, speed: 4.3, reach: 1.25, pounce: 3.3, rest: 5_000,
  /** Lantern: how wide, how long, and how long until it helps again. */ circle: 5, glow: 12_000, recover: 60_000,
  /** This many this close make it wait longer. */ pack: 3, packNear: 10, packStalk: 1.8,
};
/** The bear's own ground: off the path, between the spring and the clearing. It never goes further from the middle than `leash`. */
export const DEN = { x: 2012, z: 18, r: 11, leash: 14 };
const BEAR = { hears: 12, roar: 6_000, watch: 10_000, run: 3.4, charge: 6.2, bold: 1.5, reach: 1.4 };

type Stage = 'warn' | 'stalk' | 'chase' | 'hold' | 'flinch' | 'back' | 'edge' | 'leave' | 'rest' | 'roar' | 'watch' | 'bluff' | 'charge' | 'turn' | 'home' | 'pin';
export interface Hunter {
  kind: (typeof HUNTERS)[number]; stage: Stage; since: number; until: number; x: number; z: number; yaw: number; move: HunterMove; moveAt: number;
  target: number; /** When the chase ends at the latest. */ end: number; restUntil: number; shown: boolean;
}
export type HuntOut =
  | { e: 'howl'; to: number[]; x: number; z: number; ms: number }
  | { e: 'chase'; id: number; by: Hunter['kind'] }
  | { e: 'flinch'; id: number }
  | { e: 'survived'; id: number }
  | { e: 'pinned'; id: number }
  | { e: 'woken'; id: number };
interface Visit { /** When they were last safe. */ since: number; danger: number; need: number }

const { atan2, cos, hypot, max, min, sin, PI } = Math;
const far = (a: Spot, b: Spot) => hypot(a.x - b.x, a.z - b.z);
const toward = (a: Spot, b: Spot) => atan2(b.x - a.x, b.z - a.z);
const between = (a: number, b: number) => atan2(sin(b - a), cos(b - a));

/** One werewolf or one bear for everyone in the woods. Pure: time and chance are passed in. */
// shortcut: one hunter per room, so two groups far apart take turns; keep a list of them if the woods get crowded.
export class HunterDirector {
  hunter: Hunter | null = null;
  private visits = new Map<number, Visit>();
  private caught = new Map<number, number>();
  private lamps = new Map<string, number>(); // when each old lantern began to protect someone
  private way: { list: Spot[]; to: Spot; at: number } | null = null;
  private nears = 0; private ran = false; private bluffed = false; private goal: Spot | null = null; private lost = 0; private bearFrom = 0; private met = 0; private quietUntil = 0;
  private rnd: () => number;
  constructor(rnd: () => number = Math.random) { this.rnd = rnd; }

  /** `lanterns` are the old ones that burn. `taken` while the Watcher is about: only one of them at a time. */
  tick(now: number, dt: number, all: readonly Prey[], lanterns: readonly Spot[], taken: boolean): HuntOut[] {
    const out: HuntOut[] = [], brave = all.filter((g) => !g.calm);
    for (const id of this.visits.keys()) if (!brave.some((g) => g.id === id)) this.visits.delete(id);
    for (const [id, until] of this.caught) if (now > until) this.caught.delete(id);
    for (const g of brave) {
      const v = this.visits.get(g.id) ?? { since: now, danger: 0, need: this.need() };
      this.visits.set(g.id, v);
      if (!mayScare(g.x, g.z)) Object.assign(v, { since: now, danger: 0 });
      else if (this.fair(g, now)) v.danger += (dt / HUNT.patience) * (0.35 + 0.65 * min(1, far(g, CAMP) / 70));
    }
    if (!this.hunter && !taken && now >= this.quietUntil) this.begin(brave, all, now, out);
    if (this.hunter?.stage === 'pin') { if (!all.some((p) => p.id === this.hunter!.target)) this.runAway(this.hunter, now); }
    else if (this.hunter?.stage === 'leave') this.away(this.hunter, brave, now, dt);
    else if (this.hunter?.kind === 'werewolf') this.wolf(this.hunter, all, brave, lanterns, now, dt, out);
    else if (this.hunter) this.bear(this.hunter, all, brave, now, dt, out);
    return out;
  }
  row(now: number): HunterRow | null {
    const h = this.hunter;
    return h?.shown ? [HUNTERS.indexOf(h.kind), HUNTER_MOVES.indexOf(h.move), round(h.x), round(h.z), round(h.yaw), Math.round(now - h.moveAt)] : null;
  }
  /** Whoever it is after now. A bear that only sniffs about is after nobody. */
  get danger(): { id: number; by: Hunter['kind'] } | undefined {
    const h = this.hunter;
    return h && !['edge', 'leave', 'rest', 'turn', 'home'].includes(h.stage) ? { id: h.target, by: h.kind } : undefined;
  }
  /** The Guardian's strike: it flinches, runs, and hunts nobody for a while. Before it has come near, a strike beside the one it wants is enough. */
  struck(from: Spot, all: readonly Prey[], now: number): { hit: boolean; saved?: number } {
    const h = this.hunter, prey = h && all.find((p) => p.id === h.target);
    if (!h || h.stage === 'leave' || !(h.shown ? far(h, from) <= GUARD.strike : prey && far(prey, from) <= GUARD.strike)) return { hit: false };
    const saved = this.danger?.id;
    if (h.shown) this.runAway(h, now, from); else this.hunter = null;
    this.quietUntil = now + GUARD.safeMs;
    return { hit: true, ...(saved !== undefined && { saved }) };
  }
  /** What becomes of someone who was pinned. */
  release(id: number, saved: boolean, now: number) {
    if (this.hunter?.stage !== 'pin' || this.hunter.target !== id) return;
    this.visits.delete(id);
    this.caught.set(id, now + (saved ? GUARD.safeMs : HUNT.mercy));
    if (saved) this.runAway(this.hunter, now); else this.hunter = null;
  }
  private runAway(h: Hunter, now: number, from?: Spot) {
    if (from) h.yaw = toward(h, from);
    this.turn(h, 'leave', now, 10_500);
    this.set(h, 'flinch', now);
  }
  /** Off between the trees, and gone once nobody looks. */
  private away(h: Hunter, brave: readonly Prey[], now: number, dt: number) {
    if (h.move === 'flinch') { if (now - h.moveAt < 1500) return; if (clear(h, { x: h.x - sin(h.yaw) * 0.4, z: h.z - cos(h.yaw) * 0.4 })) this.land(h, -0.34); }
    if (now > h.until || (now - h.since > 1500 && !watched(h, brave) && brave.every((p) => far(p, h) > HUNT.least))) { this.hunter = null; if (h.kind === 'bear') this.bearFrom = now + GUARD.safeMs; return; }
    this.goal ??= this.flee(h, brave.find((p) => p.id === h.target), 40);
    if (this.go(h, this.goal, HUNT.speed, now, dt)) this.set(h, h.kind === 'bear' ? 'charge' : 'run', now);
    else { this.set(h, 'idle', now); this.goal = null; }
  }
  /** Whether this player may be hunted now. */
  private fair(g: Prey, now: number) { const v = this.visits.get(g.id); return !g.calm && !g.busy && !g.safe && mayScare(g.x, g.z) && !!v && now - v.since >= HUNT.quiet && !this.caught.has(g.id); }
  private need() { return 0.75 + this.rnd() * 0.5; }

  private begin(brave: readonly Prey[], all: readonly Prey[], now: number, out: HuntOut[]) {
    const fair = brave.filter((g) => this.fair(g, now)), guest = now >= this.bearFrom && fair.find((g) => far(g, DEN) > 24 && far(g, DEN) < 46);
    // The bear is simply at home when someone comes that way.
    if (guest) { const at = this.hidden(guest, all, () => { const w = this.rnd() * 2 * PI, d = this.rnd() * DEN.r * 0.6; return { x: DEN.x + sin(w) * d, z: DEN.z + cos(w) * d }; }); if (at) { this.enter('bear', at, guest.id, 'rest', now); this.met = now; return; } }
    const g = fair.find((p) => { const v = this.visits.get(p.id)!; return v.danger >= v.need && far(p, DEN) > 24; });
    if (!g) return;
    // Everyone near shares this hunt.
    for (const p of brave) if (far(p, g) < 60) Object.assign(this.visits.get(p.id)!, { danger: 0, need: this.need() });
    const w = this.rnd() * 2 * PI, at = { x: g.x + sin(w) * 60, z: g.z + cos(w) * 60 };
    this.enter('werewolf', at, g.id, 'warn', now);
    this.hunter!.shown = false;
    this.hunter!.until = now + HUNT.warn;
    out.push({ e: 'howl', to: brave.filter((p) => far(p, g) < 60 && mayScare(p.x, p.z)).map((p) => p.id), ...at, ms: HUNT.warn });
  }
  private enter(kind: Hunter['kind'], at: Spot, target: number, stage: Stage, now: number) {
    this.hunter = { kind, stage, since: now, until: 0, x: at.x, z: at.z, yaw: this.rnd() * 6.28, move: 'idle', moveAt: now, target, end: Infinity, restUntil: 0, shown: true };
    this.way = this.goal = null; this.bluffed = this.ran = false; this.lost = 0;
  }
  /** A place nobody could be looking at, far enough from everyone, that leads to the player. */
  private hidden(g: Prey, all: readonly Prey[], pick: () => Spot): Spot | undefined {
    for (let i = 0; i < 60; i++) {
      const at = pick();
      if (i < 40 && !clear(at, g)) continue; // best where its eyes show between the trees
      if (mayStand(at.x, at.z) && all.every((o) => far(o, at) >= HUNT.least + 1) && !watched(at, all)) return i % 8 || findPath(at, g) ? at : undefined;
    }
    return undefined;
  }
  private turn(h: Hunter, stage: Stage, now: number, ms = 0) { Object.assign(h, { stage, since: now, until: now + ms }); this.way = this.goal = null; this.lost = 0; }
  private set(h: Hunter, move: HunterMove, now: number) { if (h.move !== move) Object.assign(h, { move, moveAt: now }); }
  private face(h: Hunter, to: Spot, dt: number, rate = 3) { const by = between(h.yaw, toward(h, to)), most = rate * dt; h.yaw += max(-most, min(most, by)); return Math.abs(by) < 0.25; }

  /** One step towards a place, round whatever is in the way. False when there is no way or it has arrived. */
  private go(h: Hunter, to: Spot, speed: number, now: number, dt: number, ok: (p: Spot) => boolean = () => true): boolean {
    let next: Spot | undefined = far(h, to) < 14 && clear(h, to) ? to : undefined;
    if (!next) {
      if (!this.way || now - this.way.at > 700 || (far(this.way.to, to) > 1.5 && now - this.way.at > 250)) this.way = { list: findPath(h, to) ?? [], to: { ...to }, at: now };
      const { list } = this.way;
      for (let i = min(7, list.length - 1); i >= 0; i--) if (clear(h, list[i]!)) { next = list[i]; list.splice(0, i); break; }
    }
    if (!next || far(h, next) < 0.05) return false;
    const want = toward(h, next), by = between(h.yaw, want), most = 5 * dt;
    h.yaw += max(-most, min(most, by));
    // Sharp corners cost it speed, which is what a runner can use.
    const step = min(far(h, next), speed * max(0.35, cos(by)) * dt), x = h.x + sin(want) * step, z = h.z + cos(want) * step;
    if (!mayStand(x, z) || !ok({ x, z })) return false;
    Object.assign(h, { x, z });
    return true;
  }
  /** Somewhere to go that is further from the player. */
  private flee(h: Hunter, g: Spot | undefined, d: number): Spot {
    const away = g ? toward(g, h) : h.yaw;
    for (let i = 0; i < 24; i++) { const w = away + (this.rnd() - 0.5) * (0.6 + i * 0.12), p = { x: h.x + sin(w) * d, z: h.z + cos(w) * d }; if (mayStand(p.x, p.z)) return p; }
    return { x: h.x, z: h.z };
  }
  /** The animation carried it here. */
  private land(h: Hunter, metres: number) { Object.assign(h, { x: h.x + sin(h.yaw) * metres, z: h.z + cos(h.yaw) * metres }); }
  private woken(g: Prey, now: number, out: HuntOut[]) {
    const { id } = g;
    if (g.guarded) { this.turn(this.hunter!, 'pin', now); this.set(this.hunter!, 'idle', now); out.push({ e: 'pinned', id }); return; }
    this.hunter = null;
    this.visits.delete(id);
    this.caught.set(id, now + HUNT.mercy);
    out.push({ e: 'woken', id });
  }
  /** The old lantern that protects someone here, if one does. */
  private shelter(g: Prey, lanterns: readonly Spot[], now: number): (Spot & { r?: number }) | undefined {
    return g.safe ?? lanterns.find((l) => {
      if (far(l, g) > HUNT.circle) return false;
      const key = `${l.x} ${l.z}`, since = now - (this.lamps.get(key) ?? -Infinity);
      if (since >= HUNT.glow + HUNT.recover) this.lamps.set(key, now);
      return since < HUNT.glow || since >= HUNT.glow + HUNT.recover;
    });
  }

  private wolf(h: Hunter, all: readonly Prey[], brave: readonly Prey[], lanterns: readonly Spot[], now: number, dt: number, out: HuntOut[]) {
    const g = brave.find((p) => p.id === h.target), chasing = ['chase', 'hold', 'flinch', 'back'].includes(h.stage), d = g ? far(g, h) : Infinity;
    const survive = () => { if (chasing) out.push({ e: 'survived', id: h.target }); };
    if (!g || g.busy) {
      if (!g && !all.some((p) => p.id === h.target)) survive(); // out through the gate
      if (h.stage === 'warn') this.hunter = null; else this.turn(h, 'leave', now, 9000);
      return;
    }
    if (h.stage !== 'edge' && !mayScare(g.x, g.z)) {
      survive();
      if (h.stage === 'warn') this.hunter = null; else this.turn(h, 'edge', now, 9000);
      return;
    }
    if (chasing && now > h.end) { survive(); this.turn(h, 'leave', now, 9000); return; }
    switch (h.stage) {
      case 'warn': {
        if (now < h.until) return;
        const at = this.hidden(g, all, () => { const w = g.gaze + PI + (this.rnd() - 0.5) * 3.4, r = HUNT.least + 2 + this.rnd() * 8; return { x: g.x + sin(w) * r, z: g.z + cos(w) * r }; });
        if (!at) { if (now > h.until + 20_000) this.hunter = null; return; }
        Object.assign(h, at, { shown: true, yaw: toward(at, g) });
        const [a, b] = HUNT.stalk, pack = brave.filter((p) => far(p, g) < HUNT.packNear).length >= HUNT.pack;
        this.turn(h, 'stalk', now, (a + this.rnd() * (b - a)) * (pack ? HUNT.packStalk : 1));
        return;
      }
      case 'stalk': {
        // It goes when you go and stops when you stop, and keeps its distance.
        const moves = g.speed > 0.4;
        if (d < HUNT.least + 1) { this.goal ??= this.flee(h, g, 8); if (!this.go(h, this.goal, 2.2, now, dt)) this.goal = null; this.set(h, 'stalk', now); }
        else if (moves && d > HUNT.least + 4) { this.goal = null; this.set(h, this.go(h, g, min(3.2, max(1.1, g.speed * 1.05)), now, dt) ? 'stalk' : 'idle', now); }
        else { this.goal = null; this.set(h, 'idle', now); this.face(h, g, dt); }
        if (now < h.until) return;
        this.turn(h, 'chase', now);
        h.end = now + HUNT.chase;
        out.push({ e: 'chase', id: g.id, by: h.kind });
        return;
      }
      case 'chase': {
        if (h.move === 'lunge') {
          const t = LEAP.from + ((now - h.moveAt) / 1000) * LEAP.rate, gone = leapAt(t), at = { x: h.x + sin(h.yaw) * gone, z: h.z + cos(h.yaw) * gone };
          if (t > 0.5 && t < 1.1 && !g.safe && far(at, g) < HUNT.reach) { if (g.guarded) this.land(h, gone); return this.woken(g, now, out); }
          if (t < 1.35) return;
          this.land(h, gone);
          h.restUntil = now + HUNT.rest;
          this.set(h, 'run', now);
          return;
        }
        if (this.shelter(g, lanterns, now)) return this.turn(h, 'hold', now);
        // Turned to face it, torch in hand.
        if (g.torch && d < 8 && cos(toward(g, h) - g.gaze) > 0.7) {
          this.turn(h, 'flinch', now, 1500);
          this.set(h, 'flinch', now);
          h.yaw = toward(h, g);
          out.push({ e: 'flinch', id: g.id });
          return;
        }
        if (d < HUNT.reach && clear(h, g)) return this.woken(g, now, out);
        if (d < HUNT.pounce && now > h.restUntil) {
          const w = toward(h, g), end = { x: h.x + sin(w) * LEAP.metres, z: h.z + cos(w) * LEAP.metres };
          if (clear(h, end)) { h.yaw = w; this.set(h, 'lunge', now); return; }
        }
        if (this.go(h, g, HUNT.speed, now, dt)) { this.lost = 0; this.set(h, 'run', now); return; }
        this.set(h, 'idle', now);
        this.face(h, g, dt);
        if ((this.lost += dt) > 6) { survive(); this.turn(h, 'leave', now, 9000); } // no way to them
        return;
      }
      case 'flinch':
        if (now < h.until) return;
        if (clear(h, { x: h.x - sin(h.yaw) * 0.4, z: h.z - cos(h.yaw) * 0.4 })) this.land(h, -0.34);
        this.turn(h, 'back', now, 3500);
        return;
      case 'back': {
        const p = { x: h.x - sin(h.yaw) * dt, z: h.z - cos(h.yaw) * dt };
        this.face(h, g, dt);
        if (mayStand(p.x, p.z)) Object.assign(h, p);
        this.set(h, 'retreat', now);
        if (now > h.until) this.turn(h, 'chase', now);
        return;
      }
      case 'hold': {
        const l = this.shelter(g, lanterns, now);
        if (!l) return this.turn(h, 'chase', now);
        const from = far(h, l), r = l.r ?? HUNT.circle;
        if (from > r + 2.5) this.set(h, this.go(h, g, 2.4, now, dt, (p) => far(p, l) > r + 1) ? 'stalk' : 'idle', now);
        else if (from < r + 1) { const p = { x: h.x - sin(toward(h, l)) * 2 * dt, z: h.z - cos(toward(h, l)) * 2 * dt }; if (mayStand(p.x, p.z)) Object.assign(h, p); this.set(h, 'retreat', now); this.face(h, g, dt); }
        else { this.set(h, 'idle', now); this.face(h, g, dt); }
        return;
      }
      case 'edge': {
        // Up and down along the edge of the light, then it stares, then it goes.
        if (now > h.until) return this.turn(h, 'leave', now, 9000);
        const side = Math.floor((now - h.since) / 2600);
        if (side > 1 || d > 30) { this.set(h, 'idle', now); this.face(h, g, dt); return; }
        const w = toward(h, g) + (side % 2 ? -1 : 1) * PI / 2, p = { x: h.x + sin(w) * 2, z: h.z + cos(w) * 2 };
        if (this.go(h, p, 1.1, now, dt)) this.set(h, 'stalk', now); else { this.set(h, 'idle', now); this.face(h, g, dt); }
      }
    }
  }

  private bear(h: Hunter, all: readonly Prey[], brave: readonly Prey[], now: number, dt: number, out: HuntOut[]) {
    const fair = brave.filter((g) => this.fair(g, now)), nearest = [...fair].sort((a, b) => far(a, h) - far(b, h))[0];
    const calm = ['rest', 'home', 'turn'].includes(h.stage), g = calm ? nearest : fair.find((p) => p.id === h.target), d = g ? far(g, h) : Infinity, home = (p: Spot) => far(p, DEN) < DEN.leash;
    const back = () => { if (Math.abs(between(h.yaw, toward(h, DEN))) > 2 && far(h, DEN) > 3) { this.turn(h, 'turn', now, 2800); this.set(h, 'turn', now); } else this.turn(h, 'home', now, 12_000); };
    const escape = () => { if (h.stage === 'charge') out.push({ e: 'survived', id: h.target }); back(); };
    if (!calm && !g) return escape(); // left, went calm, or opened a menu
    switch (h.stage) {
      case 'turn':
        if (now < h.until) return;
        h.yaw += PI;
        return this.turn(h, 'home', now, 12_000);
      case 'home':
        this.set(h, this.go(h, DEN, 1, now, dt, home) ? 'walk' : 'idle', now);
        if (far(h, DEN) < 2 || now > h.until) this.turn(h, 'rest', now, 5000);
        return;
      case 'rest': {
        if (g && far(g, DEN) < 24) this.met = now;
        // Nobody comes: it wanders off for a while, or it would keep the werewolf away for ever.
        if (!all.some((p) => far(p, h) < 50) || ((!nearest || now - this.met > 60_000) && !watched(h, all))) { this.hunter = null; this.bearFrom = now + 180_000; return; }
        if (g && (d < BEAR.hears || far(g, DEN) < DEN.r) && now > h.restUntil) {
          this.set(h, 'idle', now);
          if (!this.face(h, g, dt, 2.5)) return;
          h.target = g.id;
          this.nears = d; this.ran = this.bluffed = false;
          this.turn(h, 'roar', now, BEAR.roar);
          this.set(h, 'roar', now);
          return;
        }
        if (now < h.until) { if (h.move !== 'idle') this.set(h, 'sniff', now); return; }
        this.goal ??= { x: DEN.x + (this.rnd() - 0.5) * DEN.r, z: DEN.z + (this.rnd() - 0.5) * DEN.r };
        if (this.go(h, this.goal, 1, now, dt, home) && now < h.until + 9000) this.set(h, 'walk', now);
        else { this.set(h, 'sniff', now); this.turn(h, 'rest', now, 6000 + this.rnd() * 6000); }
        return;
      }
      case 'roar':
        if (now - h.since > 1500 && g!.speed > BEAR.run) this.ran = true;
        if (now >= h.until) { this.turn(h, 'watch', now, BEAR.watch); this.set(h, 'idle', now); }
        return;
      case 'watch': {
        this.face(h, g!, dt);
        if (now - h.since < 1200) return; // a moment to understand
        if (d > BEAR.hears + 3 || far(g!, DEN) > DEN.leash + 2) { h.restUntil = now + 6000; return back(); }
        const angry = this.ran || g!.speed > BEAR.run || d < this.nears - BEAR.bold || d < 4 || now > h.until;
        if (!angry) return;
        this.ran = false; this.nears = d;
        const reach = bluffAt(9), end = { x: h.x + sin(h.yaw) * reach, z: h.z + cos(h.yaw) * reach };
        if (!this.bluffed && d > reach + 1 && home(end) && clear(h, end)) { this.bluffed = true; this.turn(h, 'bluff', now, 2800); this.set(h, 'bluff', now); return; }
        if (!this.bluffed) { this.bluffed = true; this.turn(h, 'roar', now, 4400); this.set(h, 'roar', now); h.moveAt = now; return; } // no room to run: it roars once more
        this.turn(h, 'charge', now, 6000);
        this.set(h, 'charge', now);
        out.push({ e: 'chase', id: g!.id, by: h.kind });
        return;
      }
      case 'bluff':
        if (now < h.until) return;
        this.land(h, bluffAt(9));
        this.nears = d;
        this.turn(h, 'watch', now, BEAR.watch);
        this.set(h, 'idle', now);
        return;
      case 'charge':
        if (d < BEAR.reach && clear(h, g!)) return this.woken(g!, now, out);
        if (now > h.until || far(g!, DEN) > DEN.leash + 1 || !this.go(h, g!, BEAR.charge, now, dt, home)) { h.restUntil = now + 8000; return escape(); }
    }
  }
}
const round = (n: number) => Math.round(n * 100) / 100;
