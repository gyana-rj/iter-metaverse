import { PROPS, ROADS, type Vec2 } from './campusLayout.ts';
import { istDay, istMinute, istStart } from './progress.ts';

/**
 * The two college buses. The timetable is by campus time; the server drives them (Buses in the server) and everybody works out from `s`,
 * the metres driven, where a bus is. What a path describes is the rear axle: it always points along its path, so the front swings wide by itself.
 */

/** Metres, from the middle of the bus, which faces its nose. Keep in step with assets/blender/bus.py. */
export const BUS = { nose: 4.1, tail: 4.03, half: 1.12, mirrors: 1.25, rear: -2.4, base: 5, floor: 0.62, doorAt: 3.48, wheel: 0.46, height: 2.8 } as const;
/** Minutes after midnight. */
export const BUS_TIMES = { lights: 18 * 60 + 30, doors: 18 * 60 + 40, engine: 18 * 60 + 48, leave: [18 * 60 + 50, 18 * 60 + 57], shut: 0.25, back: [8 * 60 + 1.5, 8 * 60] } as const;
export type BusNo = 0 | 1;
export const BUSES: readonly BusNo[] = [0, 1];

// ---------------------------------------------------------------- the way they drive

const road = (id: string) => ROADS.find((r) => r.id === `way/${id}`)!.points;
/** The points of a road from one of them to another, whichever way that is. */
function cut(points: readonly Vec2[], from: Vec2, to: Vec2): Vec2[] {
  const at = (q: Vec2) => { const i = points.findIndex((p) => p[0] === q[0] && p[1] === q[1]); if (i < 0) throw new Error(`The bus route no longer meets the road at ${q}`); return i; };
  const i = at(from), j = at(to);
  return i <= j ? points.slice(i, j + 1) : points.slice(j, i + 1).reverse();
}
const EAST = road('872882948'), WEST = road('703807033'), NORTH = road('703807041'), RING = road('703807039').slice(0, -1);
const SOUTH = road('703807038'), DOWN = road('703807040');
/** Beyond the wall: the gate road goes on to a road that runs along it, where the buses turn left and out of sight. Nobody walks there. */
export const OUTSIDE = { gap: [-16.6, -141.98], half: 3.6, spur: [[-16.55, -141.88], [-15.2, -157]], road: [[-150, -157], [240, -157]], width: 7 } as const satisfies { gap: Vec2; half: number; spur: Vec2[]; road: Vec2[]; width: number };
/** Straight through the Main Gate, between the posts, and away on that road. */
const GATE: Vec2[] = [[-23.6, -95.4], [-23.45, -99], [-23.42, -104], [-23, -108], [-21.86, -113.5], [-19.8, -125.7], [-16.4, -141.88], [-15.9, -147], [-17, -152.6], [-22.5, -157], [-30, -158.6], [-40, -158.8], [-118, -158.8]];
const PLAZA: Vec2[] = [[127.6, 42.81], [124.65, 43.16], [121.98, 43.91], [115.39, 47.81]];
const TO_GATE: Vec2[] = [...PLAZA, ...cut(EAST, [109.69, 51.76], [10, 52.25]), [2, 57.4], [-3, 60.8], [-7, 63.2], [-10.4, 61.8], [-12.6, 57], [-16.4, 51], ...cut(WEST, [-29.9, 23.01], [-4.05, -1.79]), ...cut(RING, [-2.86, -3.42], [1.02, -4.01]), ...cut(NORTH, [3.21, -9.42], [-20.48, -62.52]), [-23.4, -84], ...GATE];
const TO_PLAZA: Vec2[] = [...GATE.toReversed(), [-22.6, -92], ...cut(DOWN, [-16.24, -63.56], [7.63, -6.71]), [3.2, -1], [2.8, 1], [1.4, 2.2], [-1, 2.6], [-6, 3.8], ...cut(SOUTH, [-15.57, 6.56], [-15.99, 43.29]), [-11.6, 54.5], [-8.6, 60.6], [-3.5, 60.6], [2, 57], ...cut(EAST, [10, 52.25], [108.31, 47.26]), [106.4, 42.4], [105, 38], [106.9, 32.2], [111.8, 28.4], [122, 24.7], [135, 19.9], [141.4, 18.4], [144.3, 21.8], [145.1, 31], [146, 40], [143.2, 45.7]];

const STEP = 0.5;
export interface BusPath { x: number[]; z: number[]; /** Which way the bus points, as every yaw in the game. */ yaw: number[]; /** How sharp the turn is, 1 over its radius; left is positive. */ bend: number[]; length: number; /** From here on it drives backwards. */ back: number; /** The most it does at each point, in m/s. */ limit: number[] }
function even(points: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [points[0]!];
  for (let i = 1, left = 0; i < points.length; i++) {
    const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!, len = Math.hypot(bx - ax, bz - az);
    for (; left + STEP <= len; ) { left += STEP; out.push([ax + ((bx - ax) * left) / len, az + ((bz - az) * left) / len]); }
    left -= len;
  }
  return out;
}
function round(points: readonly Vec2[], times: number): Vec2[] {
  let p = even(points);
  for (let n = 0; n < times; n++) p = p.map((q, i) => { const a = p[i - 1], b = p[i + 1]; return a && b ? [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4] : q; });
  return even(p);
}
const FAST = 5.6, SLOW = 1.3, SPEED_UP = 0.7, BRAKE = 1.1;
export const BUS_BRAKE = 2.6;
function measure(points: Vec2[], back = Infinity): BusPath {
  const n = points.length, yaw: number[] = [], bend: number[] = [], turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const from = Math.min(n, Math.round(back / STEP)), part = (i: number) => (i < from ? [0, from - 1] : [from, n - 1]) as [number, number];
  for (let i = 0; i < n; i++) { const [lo, hi] = part(i), a = points[Math.max(lo, i - 1)]!, b = points[Math.min(hi, i + 1)]!; yaw.push(Math.atan2(b[0] - a[0], b[1] - a[1]) + (i < from ? 0 : Math.PI)); }
  for (let i = 0; i < n; i++) { const [lo, hi] = part(i), a = Math.max(lo, i - 2), b = Math.min(hi, i + 2); bend.push(b > a ? turn(yaw[a]!, yaw[b]!) / ((b - a) * STEP) : 0); }
  const limit = bend.map((k, i) => (i >= from ? SLOW : Math.min(FAST, Math.sqrt(1.1 / Math.max(0.01, Math.abs(k))), Math.abs(points[i]![1] + 102) < 9 && points[i]![0] < 0 ? 2.6 : FAST)));
  limit[0] = limit[n - 1] = 0;
  if (from < n) limit[from - 1] = limit[from] = 0;
  for (let i = n - 2; i >= 0; i--) limit[i] = Math.min(limit[i]!, Math.sqrt(limit[i + 1]! ** 2 + 2 * BRAKE * STEP));
  for (let i = 1; i < n; i++) limit[i] = Math.min(limit[i]!, Math.sqrt(limit[i - 1]! ** 2 + 2 * SPEED_UP * STEP));
  return { x: points.map((p) => p[0]), z: points.map((p) => p[1]), yaw, bend, length: (n - 1) * STEP, back: from < n ? from * STEP : Infinity, limit };
}
/** Out of the parking place and off, for each bus. */
function outward(b: BusNo): Vec2[] {
  const [x, z, turned] = PROPS.buses[1 - b]!, yaw = turned + Math.PI / 2, s = Math.sin(yaw), c = Math.cos(yaw), at = (d: number): Vec2 => [x + s * d, z + c * d]; // Bus 1 is the one in front
  const lead = 15, all = round([at(BUS.rear - lead), at(BUS.rear + 5), ...(b ? [[139.09, 45.15], [129.97, 43.06]] as Vec2[] : []), ...TO_GATE], 130);
  return all.slice(all.reduce((best, p, i) => { const q = at(BUS.rear); return Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.hypot(all[best]![0] - q[0], all[best]![1] - q[1]) ? i : best; }, 0));
}
/** Home again: past the place, and backwards into it the way it came out. */
function inward(out: Vec2[]): BusPath {
  const turn = 26, tail = out.slice(0, turn / STEP + 1), way = round([...TO_PLAZA, ...tail.slice(-14)], 130);
  return measure([...way, ...tail.toReversed()], way.length * STEP);
}
let paths: { out: BusPath; in: BusPath }[] | undefined;
export const busPath = (b: BusNo, leg: 'out' | 'in') => (paths ??= BUSES.map((n) => { const out = outward(n); return { out: measure(out), in: inward(out) }; }))[b]![leg];

export interface BusPose { /** The middle of the bus. */ x: number; z: number; yaw: number; /** How far the front wheels are turned, left positive. */ steer: number }
export function busPose(p: BusPath, s: number): BusPose {
  const at = Math.max(0, Math.min(p.length, s)) / STEP, i = Math.min(p.x.length - 2, Math.floor(at)), f = at - i, mix = (a: number[]) => a[i]! + (a[i + 1]! - a[i]!) * f;
  const yaw = p.yaw[i]! + Math.atan2(Math.sin(p.yaw[i + 1]! - p.yaw[i]!), Math.cos(p.yaw[i + 1]! - p.yaw[i]!)) * f;
  return { x: mix(p.x) - Math.sin(yaw) * BUS.rear, z: mix(p.z) - Math.cos(yaw) * BUS.rear, yaw, steer: Math.atan(mix(p.bend) * BUS.base) };
}
/** From the middle of a bus: `ahead` and to its `left`. */
export const fromBus = (p: BusPose, ahead: number, left: number) => ({ x: p.x + Math.sin(p.yaw) * ahead + Math.cos(p.yaw) * left, z: p.z + Math.cos(p.yaw) * ahead - Math.sin(p.yaw) * left });
export const toBus = (p: BusPose, x: number, z: number) => { const dx = x - p.x, dz = z - p.z; return { ahead: Math.sin(p.yaw) * dx + Math.cos(p.yaw) * dz, left: Math.cos(p.yaw) * dx - Math.sin(p.yaw) * dz }; };
export const parkedPose = (b: BusNo) => busPose(busPath(b, 'out'), 0);

// ---------------------------------------------------------------- the timetable

const TURN_ROUND = 1.5; // seconds between driving forwards and backwards
const clocks = new Map<BusPath, number[]>();
/** Seconds after setting off at every point of the path, with nobody in the way. */
function clockOf(p: BusPath): number[] {
  let c = clocks.get(p);
  if (!c) { c = [0]; for (let i = 1; i < p.x.length; i++) { const v = (p.limit[i]! + p.limit[i - 1]!) / 2; c.push(c[i - 1]! + (v ? STEP / v : TURN_ROUND)); } clocks.set(p, c); }
  return c;
}
export const driveTime = (p: BusPath) => clockOf(p).at(-1)!;
/** How far it has come, and how fast it goes, `t` seconds after setting off. */
export function driven(p: BusPath, t: number): { s: number; v: number } {
  const c = clockOf(p);
  if (t <= 0) return { s: 0, v: 0 };
  if (t >= c.at(-1)!) return { s: p.length, v: 0 };
  let lo = 0, hi = c.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m]! <= t) lo = m; else hi = m; }
  const a = p.limit[lo]!, b = p.limit[hi]!, f = (t - c[lo]!) / (c[hi]! - c[lo]!);
  return a + b ? { s: (lo + (f * (2 * a + (b - a) * f)) / (a + b)) * STEP, v: a + (b - a) * f } : { s: lo * STEP, v: 0 };
}

export type Leg = 'parked' | 'out' | 'gone' | 'in';
/** Nobody travels on a Sunday evening, so the buses stay until Monday. */
export const busDay = (day: number) => (day + 4) % 7 !== 0;
/** Where the timetable has a bus, and for how many seconds it has been driving. */
export function planned(b: BusNo, now: number): { leg: Leg; t: number } {
  const day = istDay(now), m = istMinute(now), out = (m - BUS_TIMES.leave[b]) * 60, home = (m - BUS_TIMES.back[b]) * 60;
  if (out >= 0 && busDay(day)) return out < driveTime(busPath(b, 'out')) ? { leg: 'out', t: out } : { leg: 'gone', t: 0 };
  if (!busDay(day - 1)) return { leg: 'parked', t: 0 };
  return home < 0 ? { leg: 'gone', t: 0 } : home < driveTime(busPath(b, 'in')) ? { leg: 'in', t: home } : { leg: 'parked', t: 0 };
}
/** What goes by the clock on an evening they leave. A bus that is on the road has all but its doors on. */
export function busSigns(b: BusNo, leg: Leg, now: number): { inside: boolean; engine: boolean; doors: boolean } {
  const m = istMinute(now), evening = busDay(istDay(now)) && leg === 'parked' && m >= BUS_TIMES.lights, road = leg === 'out' || leg === 'in';
  return { inside: road || evening, engine: road || (evening && m >= BUS_TIMES.engine), doors: evening && m >= BUS_TIMES.doors && m < BUS_TIMES.leave[b] - BUS_TIMES.shut };
}
/** The next bus people can still catch, from 6:40 PM on. */
export const boarding = (now: number): BusNo | undefined => (busDay(istDay(now)) && istMinute(now) >= BUS_TIMES.doors ? BUSES.find((b) => istMinute(now) < BUS_TIMES.leave[b] - BUS_TIMES.shut) : undefined);
export const busAt = (day: number, minute: number) => istStart(day) + minute * 60_000;

// ---------------------------------------------------------------- people

/** Seats two and two in seven rows from the back, numbered from the left window to the right one. */
export const SEAT_ROWS = 7;
export const BUS_SEATS = SEAT_ROWS * 4;
const ACROSS = [0.8, 0.42, -0.42, -0.8] as const;
export const seatAt = (n: number) => ({ ahead: -3.05 + Math.floor(n / 4) * 0.86, left: ACROSS[n % 4]! });
export const DRIVER = { ahead: 2.86, left: -0.52 } as const;
export const atWindow = (n: number) => n % 4 === 0 || n % 4 === 3;
/** Close enough to the open door to get on. */
export const atBusDoor = (p: BusPose, x: number, z: number) => { const { ahead, left } = toBus(p, x, z); return Math.abs(ahead - BUS.doorAt) < 1.7 && left > 0.8 && left < 3.6; };
/** Whether someone is where the bus will be within its next `reach` metres, with a hand's breadth to spare. */
export function inWay(path: BusPath, s: number, reach: number, x: number, z: number, spare = 0.32): boolean {
  for (let d = Math.min(0.5, reach); d <= reach; d += 0.5) {
    const { ahead, left } = toBus(busPose(path, s + d), x, z), back = s + d > path.back;
    if (Math.abs(left) < BUS.half + spare && ahead < BUS.nose + (back ? 0 : spare) && ahead > -BUS.tail - (back ? spare : 0)) return true;
  }
  return false;
}
/** How far ahead the driver looks: enough to stop, and a little more. */
export const busReach = (v: number) => v * 0.3 + (v * v) / (2 * BUS_BRAKE) + 1.8;
/** Sent while a bus drives, and whenever that changes. `t` is in seconds, as in `driven`; `rate` is 1 on time and 0 while it waits for someone. */
export type BusRow = [leg: Leg, t: number, rate: number];
export type Seated = [id: number, bus: BusNo, seat: number];
/** Fast travel to the buses, offered while one of them can be boarded. */
export const BUS_STOP = 'college-bus';
/** Beyond this the bus has left the map, and players get off. */
export const BUS_EDGE = -138;
