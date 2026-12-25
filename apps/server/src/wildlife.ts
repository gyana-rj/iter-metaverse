import { BEASTS, CLEARING, HUT, LAMPS, LOOP, MEADOW, MOOD, STREAM, WATER_WIDTH, isBlocked, lineDistance, woodsHeight, type Beast, type Mood, type WildRow } from '@iter/shared';

export interface Walker { x: number; z: number; /** Way they look. */ gaze: number; /** Metres a second. */ speed: number }
interface Animal { kind: Beast; x: number; y: number; z: number; yaw: number; mood: Mood; until: number; to?: { x: number; z: number }; /** Perch or home, by number. */ home: number; quietUntil: number }

/** Quiet open spots, away from the path, where the herd grazes. */
const PASTURES = [{ x: MEADOW.x + 5, z: MEADOW.z + 12 }, { x: CLEARING.x + 7, z: CLEARING.z + 11 }, { x: 1978, z: 24 }, { x: 2020, z: 20 }, { x: 2032, z: -72 }, { x: 1964, z: 2 }];
/** Owls sit on the hut and on the old path lamps; bats live under the hut's roof and by the great trees. */
const PERCHES = [{ x: HUT.x, y: woodsHeight(HUT.x, HUT.z) + 4.08, z: HUT.z }, ...LAMPS.map((l) => ({ x: l.x, y: woodsHeight(l.x, l.z) + 2.62, z: l.z }))];
const ROOSTS = [{ x: HUT.x, y: woodsHeight(HUT.x, HUT.z) + 4.6, z: HUT.z }, { x: CLEARING.x + 3, y: woodsHeight(CLEARING.x + 3, CLEARING.z + 3) + 6, z: CLEARING.z + 3 }];
const WALK = 0.9, RUN = 9, TROT = 2.6, FLY = 6;
const { atan2, cos, hypot, sin, sign, abs, min } = Math;

/** The animals of one room. Pure: time and chance are passed in. Nobody can touch or hurt them, and they never come close by themselves. */
export class Wildlife {
  animals: Animal[];
  private rnd: () => number;
  private people: readonly Walker[] = [];
  constructor(rnd: () => number = Math.random, now = 0) {
    this.rnd = rnd;
    let owls = 0, bats = 0;
    this.animals = BEASTS.map((kind, i): Animal => {
      const at = { kind, yaw: rnd() * 6.28, mood: MOOD.rest as Mood, until: now + 3000 + rnd() * 9000, home: 0, quietUntil: 0 };
      if (kind === 'fox') return { ...at, x: 2000, y: 0, z: 0, mood: MOOD.away, until: now + 40_000 + rnd() * 30_000 };
      if (kind === 'owl') { const home = owls++ ? 1 + Math.floor(rnd() * LAMPS.length) : 0; return { ...at, home, ...PERCHES[home]! }; }
      if (kind === 'bats') { const home = bats++; return { ...at, home, ...ROOSTS[home]! }; }
      const p = this.free(PASTURES[0]!, 1.5 + i * 1.5);
      return { ...at, x: p.x, y: woodsHeight(p.x, p.z), z: p.z };
    });
  }

  rows(): WildRow[] {
    const r = (n: number) => Math.round(n * 100) / 100;
    return this.animals.map((a, i) => [i, r(a.x), r(a.y), r(a.z), r(a.yaw), a.mood]);
  }
  /** Every deer lifts its head and looks at one spot. False if none is near enough to be seen. */
  stare(x: number, z: number, until: number): boolean {
    const herd = this.herd().filter((a) => a.mood !== MOOD.run && hypot(a.x - x, a.z - z) < 32);
    for (const a of herd) Object.assign(a, { mood: MOOD.stare, until, yaw: atan2(x - a.x, z - a.z), to: undefined });
    return herd.length > 0;
  }
  /** No owl calls until then: the quiet before something happens. */
  hush(until: number) { for (const a of this.animals) if (a.kind === 'owl') a.quietUntil = until; }
  private herd() { return this.animals.filter((a) => a.kind === 'stag' || a.kind === 'doe'); }

  tick(now: number, dt: number, people: readonly Walker[]) {
    this.people = people;
    for (const a of this.animals) {
      let near: Walker | undefined, away = Infinity;
      for (const p of people) { const d = hypot(p.x - a.x, p.z - a.z); if (d < away) { near = p; away = d; } }
      if (a.kind === 'owl') this.owl(a, now, dt, away);
      else if (a.kind === 'bats') this.bats(a, now, away);
      else if (a.kind === 'fox') this.fox(a, now, dt, near, away, people);
      else this.deer(a, now, dt, near, away);
    }
  }

  private deer(a: Animal, now: number, dt: number, p: Walker | undefined, away: number) {
    if (a.mood === MOOD.run) {
      if (!a.to || !this.step(a, RUN, dt) || now > a.until) this.rest(a, now);
      return;
    }
    if (p && away < (p.speed > 3.5 ? 15 : 9)) {
      // One runs, all run: to the pasture that lies furthest from people and not past them.
      const [ax, az] = [a.x - p.x, a.z - p.z];
      const open = PASTURES.map((q, i) => ({ q, i, score: (((q.x - a.x) * ax + (q.z - a.z) * az) / (away * hypot(q.x - a.x, q.z - a.z) + 1)) + (hypot(q.x - a.x, q.z - a.z) > 25 ? 1 : 0) })).sort((m, n) => n.score - m.score)[0]!;
      for (const d of this.herd()) if (hypot(d.x - a.x, d.z - a.z) < 25) Object.assign(d, { mood: MOOD.run, until: now + 14_000, home: open.i, to: this.free(open.q, 6) });
      return;
    }
    if (a.mood === MOOD.stare) { if (now > a.until) this.rest(a, now); return; }
    if (p && away < 17 && now > a.quietUntil) {
      Object.assign(a, { mood: MOOD.stare, until: now + 3500 + this.rnd() * 3000, quietUntil: now + 12_000, yaw: atan2(p.x - a.x, p.z - a.z), to: undefined });
      return;
    }
    if (a.mood === MOOD.walk) { if (!this.step(a, WALK, dt) || now > a.until) this.rest(a, now); return; }
    if (now > a.until) Object.assign(a, { mood: MOOD.walk, until: now + 9000, to: this.free(PASTURES[a.home]!, 7) });
  }
  private rest(a: Animal, now: number) { Object.assign(a, { mood: MOOD.rest, until: now + 7000 + this.rnd() * 14_000, to: undefined }); }

  /** Crosses the path far ahead of someone, stops once to look at them, and is gone for a minute or two. */
  private fox(a: Animal, now: number, dt: number, p: Walker | undefined, away: number, people: readonly Walker[]) {
    const gone = () => Object.assign(a, { mood: MOOD.away, until: now + 60_000 + this.rnd() * 60_000, to: undefined });
    if (a.mood === MOOD.away) {
      if (now < a.until || !people.length) return;
      const who = people[Math.floor(this.rnd() * people.length)]!;
      a.until = now + 2000; // if this spot will not do, look again shortly
      const i = LOOP.findIndex(([x, z]) => { const d = hypot(x - who.x, z - who.z); return d > 21 && d < 27 && cos(atan2(x - who.x, z - who.z) - who.gaze) > 0.8; });
      if (i < 0) return;
      const [cx, cz] = LOOP[i]!, across = who.gaze + Math.PI / 2, side = this.rnd() < 0.5 ? 1 : -1, [ux, uz] = [sin(across) * side, cos(across) * side];
      const from = { x: cx - ux * 13, z: cz - uz * 13 }, to = { x: cx + ux * 15, z: cz + uz * 15 };
      if (this.shut(from.x, from.z) || people.some((q) => hypot(q.x - from.x, q.z - from.z) < 20)) return;
      Object.assign(a, { ...from, y: woodsHeight(from.x, from.z), mood: MOOD.run, until: now + 16_000, to, home: 0, quietUntil: now + 4300 });
      return;
    }
    if (now > a.until) return void gone();
    if (a.mood === MOOD.stare) { if (now > a.quietUntil) a.mood = MOOD.run; return; }
    if (!a.home && now > a.quietUntil && p && away < 40) { Object.assign(a, { mood: MOOD.stare, home: 1, quietUntil: now + 2600, yaw: atan2(p.x - a.x, p.z - a.z) }); return; }
    // Someone came running: turn away from them.
    if (p && away < 11) a.to = { x: a.x + (a.x - p.x) * 3, z: a.z + (a.z - p.z) * 3 };
    if (!this.step(a, p && away < 11 ? RUN : TROT, dt)) gone();
  }

  private owl(a: Animal, now: number, dt: number, away: number) {
    const perch = PERCHES[a.home]!;
    if (a.mood === MOOD.run) {
      const d = hypot(perch.x - a.x, perch.z - a.z), k = min(1, (FLY * dt) / (d || 1));
      a.yaw = atan2(perch.x - a.x, perch.z - a.z);
      Object.assign(a, { x: a.x + (perch.x - a.x) * k, z: a.z + (perch.z - a.z) * k });
      // Up over the undergrowth and down again on to the perch.
      const want = perch.y + min(3.2, d * 0.35);
      a.y += (want - a.y) * min(1, dt * (d < 4 ? 6 : 1.6));
      if (d < 0.1) Object.assign(a, { ...perch, mood: MOOD.rest, until: now + 9000 });
      return;
    }
    if (a.home && away < 4.5) {
      const far = PERCHES.map((q, i) => ({ i, d: hypot(q.x - a.x, q.z - a.z) })).filter(({ i, d }) => i && i !== a.home && d > 18 && this.animals.every((o) => o.kind !== 'owl' || o.home !== i)).sort((m, n) => m.d - n.d);
      Object.assign(a, { mood: MOOD.run, home: far[Math.floor(this.rnd() * 3)]!.i });
      return;
    }
    if (now < a.until) return;
    if (a.mood === MOOD.call || now < a.quietUntil) Object.assign(a, { mood: MOOD.rest, until: now + 14_000 + this.rnd() * 22_000 });
    else Object.assign(a, { mood: MOOD.call, until: now + 2600 });
  }

  private bats(a: Animal, now: number, away: number) {
    if (a.mood === MOOD.call) { if (now > a.until) Object.assign(a, { mood: MOOD.rest, until: now + 70_000 }); return; }
    if (away < 13 && now > a.until) Object.assign(a, { mood: MOOD.call, until: now + 6000 });
  }

  /** Walks towards `to`, round anything in the way. False when it has arrived or cannot go on. */
  private step(a: Animal, speed: number, dt: number): boolean {
    const { x, z } = a.to!, left = hypot(x - a.x, z - a.z), go = min(left, speed * dt);
    if (left < 0.4) return false;
    const want = atan2(x - a.x, z - a.z);
    for (const turn of [0, 0.4, -0.4, 0.85, -0.85, 1.35, -1.35, 1.9, -1.9]) {
      const w = want + turn, look = 0.5 + speed * 0.12;
      // Never past someone at arm's length.
      if (this.people.some((p) => { const d = hypot(a.x + sin(w) * look - p.x, a.z + cos(w) * look - p.z); return d < 5 && d < hypot(a.x - p.x, a.z - p.z); })) continue;
      if (this.shut(a.x + sin(w) * look, a.z + cos(w) * look) || this.shut(a.x + sin(w) * go, a.z + cos(w) * go)) continue;
      const by = atan2(sin(w - a.yaw), cos(w - a.yaw)), most = dt * (speed > 4 ? 6 : 2.6);
      a.yaw += abs(by) < most ? by : sign(by) * most;
      Object.assign(a, { x: a.x + sin(w) * go, z: a.z + cos(w) * go });
      a.y = woodsHeight(a.x, a.z);
      return true;
    }
    return false;
  }
  /** Trunks, rocks, the hut, the edge and deep water. */
  private shut(x: number, z: number) { return isBlocked(x, z, woodsHeight(x, z), 0.45) || lineDistance(x, z, STREAM) < WATER_WIDTH / 3; }
  private free(at: { x: number; z: number }, r: number) {
    for (let i = 0; i < 30; i++) {
      const w = this.rnd() * 6.28, d = r * Math.sqrt(this.rnd()), x = at.x + sin(w) * d, z = at.z + cos(w) * d;
      if (!this.shut(x, z)) return { x, z };
    }
    return at;
  }
}
