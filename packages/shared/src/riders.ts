import { BUSES, BUS, BUS_TIMES, type BusNo, type BusPose, DRIVER, type Leg, atWindow, BUS_SEATS, busDay, fromBus, seatAt } from './bus.ts';
import { type Bit, type CrowdLook, type Member, type Person, type Queue, WEAR, along, campusWays, dice, personAt, CLOTHS, TROUSERS, SKINS, BAGS } from './crowd.ts';
import { istDay, istStart } from './progress.ts';

/** The students who are not players and take the bus, and the two drivers. As with the crowd, everything follows from the campus time, except where the bus is. */
interface Rider { bus: BusNo; member: Member; seat: number; /** When they climb in, in ms after midnight. */ on: number; driver?: true; rank: number }
const REGULAR = 8, RUNNERS = 3, AWAY = 8;
const at = (minute: number) => minute * 60_000;

/** The seats students take today. The others are for players. */
export function studentSeats(day: number, b: BusNo): number[] {
  if (!busDay(day)) return [];
  const rnd = dice(day * 2 + b), mix = (list: number[]) => list.map((n) => [rnd(), n] as const).sort((p, q) => p[0] - q[0]).map((p) => p[1]), all = Array.from({ length: BUS_SEATS }, (_, n) => n);
  return [...mix(all.filter(atWindow)).slice(0, REGULAR + 1), ...mix(all.filter((n) => !atWindow(n))).slice(0, RUNNERS - 1)]; // whoever comes last finds few windows left
}

const plans = new Map<number, Rider[]>();
/** Who takes the bus on a day, and when each of them gets there. */
export function busRiders(day: number): Rider[] {
  const had = plans.get(day);
  if (had) return had;
  const ways = campusWays(), out: Rider[] = [];
  for (const b of busDay(day) ? BUSES : []) {
    const rnd = dice(day * 2 + b + 7919), stop = ways.places.find((p) => p.id === `bus${b}`)!, leave = BUS_TIMES.leave[b], seats = studentSeats(day, b), q: Queue = { place: stop, came: [], out: [] };
    const doors = ways.places.filter((p) => p.sort === 'door' && p.id !== 'gate').map((p) => ({ p, path: ways.path(p, stop)! })).filter((d) => d.path).sort((a, c) => a.path.length - c.path.length);
    const look = (n: number): CrowdLook => ({ cloth: (n * 5 + b * 3 + Math.floor(rnd() * 3)) % CLOTHS, jeans: Math.floor(rnd() * TROUSERS), skin: Math.floor(rnd() * SKINS), hair: Math.floor(rnd() * 3), bag: Math.floor(rnd() * BAGS), wear: (rnd() < 0.2 ? WEAR.stripes : rnd() < 0.2 ? WEAR.checks : 0) | (rnd() < 0.2 ? WEAR.specs : 0), tall: 0.93 + rnd() * 0.11, wide: 0.95 + rnd() * 0.1, head: 0.95 + rnd() * 0.1, style: rnd() }); // the bag is on their lap
    const walk = (id: number, l: CrowdLook, door: (typeof doors)[number], v: number, arrive: number, bits: Bit[] = []): Member => ({ id, look: l, bits: [{ is: 'path', t0: arrive - (door.path.length / v) * 1000, t1: arrive, path: door.path, s0: 0, v, lat: 0, from: AWAY / 4, until: Infinity, doing: v > 2 ? 'hurry' : 'walk', food: false }, ...bits] });
    const end = (door: (typeof doors)[number]) => along(door.path, door.path.length, 0);
    // The driver comes first, and in the morning goes off to breakfast.
    const near = doors[0]!, mine: CrowdLook = { cloth: 15, jeans: b ? 3 : 1, skin: b ? 3 : 1, hair: 0, bag: 0, wear: 0, tall: 1.0, wide: 1.08, head: 1, style: 0.4 }, id = -7000 - b * 100, here = end(near), step = stop.spots[0]!, up = at(BUS_TIMES.lights) + b * 4000;
    out.push({ bus: b, seat: -1, on: up, driver: true, rank: 0, member: walk(id, mine, near, 1.35, up - 3000, [{ is: 'line', t0: up - 3000, t1: up, a: here, b: step, doing: 'walk', food: false }]) });
    // Five are there when the doors open, some come later, and the last run for it.
    let served = at(BUS_TIMES.doors);
    for (let n = 0; n < REGULAR + RUNNERS; n++) {
      const late = n >= REGULAR, door = doors[Math.floor(rnd() * Math.min(late ? 3 : 6, doors.length))]!, v = late ? 3.1 : 1.2 + rnd() * 0.3;
      const want = late ? at(leave) - (95 - (n - REGULAR) * 22 - rnd() * 6) * 1000 : n < 5 ? at(BUS_TIMES.lights + 2 + n * 1.4 + rnd()) : at(BUS_TIMES.doors + 1 + (n - 5 + rnd() * 0.6) * ((leave - BUS_TIMES.doors - 4) / 3));
      const arrive = Math.max(want, at(BUS_TIMES.lights) + (door.path.length / v) * 1000 + n * 2500, (q.came.at(-1) ?? 0) + 1500), before = q.out.filter((o) => o > arrive).length, a = end(door), tail = stop.spots[Math.min(before, stop.spots.length - 1)]!;
      const came = arrive + (Math.hypot(a.x - tail.x, a.z - tail.z) / (late ? 3 : 1.2)) * 1000;
      served = Math.max(came + 300, served + (late ? 2500 : 7000 + rnd() * 3000));
      q.came.push(came);
      q.out.push(served);
      out.push({ bus: b, seat: seats[n]!, on: served, rank: (n / (REGULAR + RUNNERS)) * 0.45, member: walk(id - 1 - n, look(n), door, v, arrive, [{ is: 'line', t0: arrive, t1: came, a, b: tail, doing: late ? 'hurry' : 'walk', food: false }, { is: 'queue', t0: came, t1: served, q, n }]) });
    }
  }
  if (plans.size > 2) plans.clear();
  plans.set(day, out);
  return out;
}

const PACE = 1.15;
/** Through the door and down the aisle, `t` seconds after climbing in. Undefined once they are in their place. */
function climbing(to: { ahead: number; left: number }, front: boolean, t: number) {
  const step = [BUS.doorAt, 1.95, 0] as const, way = [step, [BUS.doorAt, 0.95, 0.44], [3.3, 0.05, BUS.floor], ...(front ? [] : [[to.ahead + 0.36, 0, BUS.floor] as const]), [to.ahead + (front ? 0 : 0.3), to.left, BUS.floor]] as const;
  let left = t * PACE;
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1]!, b = way[i]!, d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left < d) { const f = left / d; return { ahead: a[0] + (b[0] - a[0]) * f, left: a[1] + (b[1] - a[1]) * f, floor: a[2] + (b[2] - a[2]) * Math.min(1, f * 1.6), turn: Math.atan2(b[1] - a[1], b[0] - a[0]) }; }
    left -= d;
  }
  return undefined;
}
export interface BusNow { leg: Leg; pose: BusPose; /** Seconds since it came home, while the driver gets off. */ home: number }
/** Everybody for the buses at a moment, added to `out` from place `n` on. Returns how many there are then. */
export function busPeople(now: number, buses: readonly BusNow[], out: Person[], n: number, wavesAt: (x: number, z: number) => boolean = () => false): number {
  const today = istDay(now), t = now - istStart(today), add = (r: Rider, m: Member) => {
    const p = (out[n++] ??= { id: 0, group: 0, rank: 0, look: m.look, x: 0, z: 0, yaw: 0, speed: 0, doing: 'walk', food: false, seat: false });
    return Object.assign(p, { id: m.id, group: m.id, rank: r.rank, look: m.look, food: false, seat: false, speed: 0, floor: undefined });
  };
  const sits = (r: Rider, { pose, leg }: BusNow) => {
    const s = r.driver ? DRIVER : seatAt(r.seat), q = fromBus(pose, s.ahead, s.left);
    Object.assign(add(r, r.member), { ...q, yaw: pose.yaw, seat: true, floor: BUS.floor, doing: r.driver || leg === 'parked' ? 'sit' : wavesAt(q.x, q.z) && (r.seat + Math.floor(t / 3000)) % 3 === 0 ? 'sit-wave' : r.seat % 5 === 2 ? 'sit-phone' : 'sit' });
  };
  // Tonight's: only from half past six on, as in the morning the buses come home with just a driver.
  const evening = t > at(BUS_TIMES.lights - 8), list = evening ? busRiders(today) : busDay(today - 1) && t < at(9 * 60) ? busRiders(today - 1).filter((r) => r.driver) : [];
  for (const r of list) {
    const bus = buses[r.bus]!;
    if (bus.leg === 'gone') continue;
    if (bus.leg !== 'parked') { sits(r, bus); continue; }
    if (!evening) { // home: off the bus, and away the way they came
      const path = r.member.bits[0]!, v = 1.3;
      if (path.is !== 'path' || bus.home > 400) continue;
      const s = path.path.length - (bus.home - 6) * v;
      if (bus.home < 4) sits(r, bus);
      else if (s > AWAY / 4) { const q = along(path.path, s, 0); Object.assign(add(r, r.member), { x: q.x, z: q.z, yaw: q.yaw + Math.PI, speed: v, doing: 'walk' }); }
      continue;
    }
    if (t < r.on) { const p = add(r, r.member); if (!personAt(r.member, t, p)) n--; continue; }
    const c = climbing(r.driver ? DRIVER : seatAt(r.seat), !!r.driver, (t - r.on) / 1000);
    if (!c) sits(r, bus);
    else Object.assign(add(r, r.member), { ...fromBus(bus.pose, c.ahead, c.left), yaw: bus.pose.yaw + c.turn, speed: PACE, doing: 'walk', floor: c.floor });
  }
  return n;
}
