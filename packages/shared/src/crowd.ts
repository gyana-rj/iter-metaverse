import { BUS, BUSES, type BusPose, fromBus, parkedPose } from './bus.ts';
import { BUILDINGS, CAFETERIA, GARDEN, PROPS, ROADS, STEPS, ZONES } from './campusLayout.ts';
import { groundAt, isBlocked } from './collision.ts';
import { PITCH, fromPitch } from './pitch.ts';
import { istDay, istStart } from './progress.ts';
import { CROWD_HOURS, isOpen } from './schedule.ts';
import { SHOPS, type ShopId, fromShop } from './shops.ts';

/**
 * The students who are not players. Where each of them is follows from the campus time alone, so every player sees the same crowd and the server sends nothing.
 * They are never solid. A day is planned in parts (CROWD_HOURS); in each, groups come out of a door, walk the footpaths, stop somewhere, and go in at a door.
 */

/** Everything random comes from here, so that a seed always gives the same day. */
export function dice(seed: number) {
  let a = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
type Rnd = () => number;
const pick = <T>(rnd: Rnd, list: readonly T[]): T => list[Math.floor(rnd() * list.length)]!;

// ---------------------------------------------------------------- where people can walk

interface Point { x: number; z: number }
interface Node extends Point { /** Half the width that can be walked on here. */ wide: number; to: { n: number; cost: number }[] }
const BODY = 0.3;
/** Whether someone can walk straight from a to b, steps included. */
function clear(a: Point, b: Point, radius = BODY): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / 0.4));
  for (let i = 0, y = groundAt(a.x, a.z, 0.6); i <= n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n, z = a.z + ((b.z - a.z) * i) / n;
    y = groundAt(x, z, y);
    if (isBlocked(x, z, y, radius)) return false;
  }
  return true;
}

function makeNodes(): Node[] {
  const nodes: Node[] = [], at = new Map<string, number>();
  const link = (a: number, b: number, k: number) => { const cost = Math.hypot(nodes[a]!.x - nodes[b]!.x, nodes[a]!.z - nodes[b]!.z) * k; nodes[a]!.to.push({ n: b, cost }); nodes[b]!.to.push({ n: a, cost }); };
  for (const { points, width, kind } of [...ROADS, { points: GARDEN.walkway, width: 1.8, kind: 'path' }]) {
    let last = -1;
    points.forEach(([x1, z1], i) => {
      const [x0, z0] = points[i - 1] ?? [x1, z1], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 3));
      for (let k = i ? 1 : n; k <= n; k++) {
        const p = { x: x0 + ((x1 - x0) * k) / n, z: z0 + ((z1 - z0) * k) / n }, key = `${p.x.toFixed(1)} ${p.z.toFixed(1)}`;
        if (isBlocked(p.x, p.z, groundAt(p.x, p.z, 0.5), BODY)) { last = -1; continue; }
        const was = at.get(key), here = was ?? nodes.push({ ...p, wide: width / 2, to: [] }) - 1;
        at.set(key, here);
        if (last >= 0 && last !== here && clear(nodes[last]!, nodes[here]!)) link(last, here, kind === 'path' ? 1 : 1.15);
        last = here;
      }
    });
  }
  // Ways that cross without sharing a point.
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const a = nodes[i]!, b = nodes[j]!, d = Math.hypot(a.x - b.x, a.z - b.z);
    if (d < 2.6 && !a.to.some((t) => t.n === j) && clear(a, b)) link(i, j, 1.3);
  }
  return nodes;
}

export interface Path { points: Point[]; /** Metres walked at each point. */ at: number[]; /** How far to the left and right of each point there is room, up to a metre. */ room: [left: number, right: number][]; length: number }
function measure(corners: Point[]): Path {
  // Close enough together that no tree or desk falls between two points unnoticed.
  const points = corners.flatMap((p, i) => { const q = corners[i + 1], n = q ? Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / 0.8)) : 1; return Array.from({ length: n }, (_, k) => (q ? { x: p.x + ((q.x - p.x) * k) / n, z: p.z + ((q.z - p.z) * k) / n } : p)); });
  const at = [0], room: [number, number][] = [];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z));
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!, d = Math.hypot(b.x - a.x, b.z - a.z) || 1, y = groundAt(p.x, p.z, 0.6);
    const side = (s: number) => { let r = 0; while (r < 1 && !isBlocked(p.x + (b.z - a.z) / d * s * (r + 0.25), p.z - (b.x - a.x) / d * s * (r + 0.25), y, 0.25)) r += 0.25; return r; };
    room.push([side(1), side(-1)]);
  });
  // They make way before they reach something, and not beside it.
  const early = room.map((_, i): [number, number] => { const near = room.slice(Math.max(0, i - 1), i + 2); return [Math.min(...near.map((r) => r[0])), Math.min(...near.map((r) => r[1]))]; });
  return { points, at, room: early, length: at.at(-1)! };
}
/** A place on a path, `lat` metres to the left of its middle where there is room. */
export function along(p: Path, s: number, lat: number): { x: number; z: number; yaw: number } {
  const d = Math.max(0, Math.min(p.length, s));
  let lo = 0, hi = p.at.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.at[m]! <= d) lo = m; else hi = m; }
  const a = p.points[lo]!, b = p.points[hi]!, len = p.at[hi]! - p.at[lo]! || 1, f = (d - p.at[lo]!) / len, dx = (b.x - a.x) / len, dz = (b.z - a.z) / len, k = lat > 0 ? 0 : 1;
  const side = Math.sign(lat) * Math.min(Math.abs(lat), p.room[lo]![k] * (1 - f) + p.room[hi]![k] * f);
  return { x: a.x + dx * d - dx * p.at[lo]! + dz * side, z: a.z + dz * d - dz * p.at[lo]! - dx * side, yaw: Math.atan2(dx, dz) };
}

/** Rounds the corners, but never through anything. */
function smooth(points: Point[]): Point[] {
  let out = points;
  for (let turn = 0; turn < 2; turn++) {
    const next = [out[0]!];
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1]!, p = out[i]!, b = out[i + 1]!, q = { x: p.x * 0.75 + a.x * 0.25, z: p.z * 0.75 + a.z * 0.25 }, r = { x: p.x * 0.75 + b.x * 0.25, z: p.z * 0.75 + b.z * 0.25 };
      if (clear(next.at(-1)!, q) && clear(q, r) && clear(r, b)) next.push(q, r);
      else next.push(p);
    }
    next.push(out.at(-1)!);
    out = next;
  }
  return out;
}

// ---------------------------------------------------------------- where people go

export type Doing = 'sit-wave' | 'walk' | 'hurry' | 'talk' | 'listen' | 'phone' | 'wait' | 'eat' | 'sit' | 'sit-talk' | 'sit-phone' | 'sit-eat';
interface Spot extends Point { yaw: number; /** They sit here. */ seat?: true }
type Sort = 'door' | 'queue' | 'table' | 'seats' | 'stand' | 'watch';
type Area = 'gate' | 'hostel' | 'class' | 'library' | 'cafeteria' | 'garden' | 'shops' | 'futsal' | 'bench' | 'bus';
interface Place extends Point { id: string; sort: Sort; area: Area; yaw: number; spots: Spot[]; shop?: ShopId; /** For doors: the way out, starting deep inside. */ inside?: Point[]; links: { n: number; cost: number }[]; busy: [number, number][] }
/** Deep enough inside a building for the last row of a group. */
const DEEP = 3.2, HIDDEN = 1;

const ring = (c: Point, n: number, r: number, turn = 0): Spot[] => Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * Math.PI * 2; return { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r, yaw: a + Math.PI }; });
const ahead = (p: Point, yaw: number, out: number, u = 0): Point => ({ x: p.x + Math.sin(yaw) * out + Math.cos(yaw) * u, z: p.z + Math.cos(yaw) * out - Math.sin(yaw) * u });
const free = (p: Point, r = BODY) => !isBlocked(p.x, p.z, groundAt(p.x, p.z, 0.5), r);

function makePlaces(): Place[] {
  const out: Place[] = [], add = (p: Omit<Place, 'links' | 'busy'>) => { out.push({ ...p, links: [], busy: [] }); };
  for (const b of BUILDINGS) {
    // The door of A-Block stands open to the fee hall, where players would see them stop existing.
    if (b.kind === 'cafeteria' || b.label === 'A-BLOCK') continue;
    const zone = ZONES.find((z) => z.label === b.label || z.id === b.label.toLowerCase().replaceAll(' ', '-')), { yaw } = b.sign, door = { x: b.sign.x, z: b.sign.z };
    if (!zone) continue;
    let near = 1;
    while (near < 5 && !free(ahead(door, yaw, near), 0.45)) near += 0.25;
    const front = ahead(door, yaw, near + 0.6);
    add({ id: b.label, sort: 'door', area: b.kind === 'hostel' || b.kind === 'ladies' ? 'hostel' : b.kind === 'library' ? 'library' : 'class', ...front, yaw, spots: [], inside: [ahead(door, yaw, -DEEP), door] });
  }
  // Out of the picture up the road, beyond where players can go.
  add({ id: 'gate', sort: 'door', area: 'gate', x: -17, z: -140, yaw: 0, spots: [], inside: [{ x: -12, z: -178 }, { x: -15.5, z: -150 }] });

  /** A line of people away from a counter, where there is room for one. */
  const queue = (id: string, area: Area, from: Point, yaw: number, us: readonly number[], first: number, n: number, shop?: ShopId) => {
    for (const u of us) {
      const spots = Array.from({ length: n }, (_, i) => ({ ...ahead(from, yaw, first + i * 0.8, u), yaw: yaw + Math.PI }));
      if (!spots.every((s) => free(s))) continue;
      add({ id, sort: 'queue', area, ...ahead(from, yaw, first + n * 0.8 + 0.4, u), yaw, spots, ...(shop && { shop }) });
      return;
    }
  };
  for (const c of CAFETERIA.counters) queue(c.name, 'cafeteria', c, c.yaw!, [0.8, 0.4, 1.2, 0, 1.6, -0.6], 1.05, 7);
  const side: Record<ShopId, number> = { momos: -0.85, dahi: 0.95, books: -0.85, gayatri: -0.95 };
  for (const s of SHOPS) queue(s.id, 'shops', s, s.yaw, [side[s.id]], 0.85, 3, s.id);

  for (const [i, t] of CAFETERIA.tables.entries()) {
    const yaw = t.yaw!;
    const seats = [-1, 1].flatMap((s) => [-0.38, 0.38].map((u) => ({ ...ahead(t, yaw, s * 0.68, u), yaw: yaw + (s > 0 ? Math.PI : 0), seat: true as const }))), at = [2.1, -2.1].map((d) => ahead(t, yaw, d)).find((p) => free(p, 0.4));
    if (at) add({ id: `table${i}`, sort: 'table', area: 'cafeteria', ...at, yaw, spots: seats });
  }
  /** Seats along an edge that people sit on with their feet in front of it. */
  const edge = (id: string, area: Area, mid: Point, yaw: number, n: number) => {
    const spots = Array.from({ length: n }, (_, i) => ({ ...ahead(mid, yaw, 0, (i - (n - 1) / 2) * 0.72), yaw, seat: true as const })), at = ahead(mid, yaw, 1.5);
    if (free(at, 0.4) && spots.every((s) => clear(at, ahead(s, yaw, 0.75), 0.25))) add({ id, sort: 'seats', area, ...at, yaw, spots });
  };
  GARDEN.platforms.forEach((p, i) => { for (let k = 0; k < 4; k++) edge(`platform${i}${k}`, 'garden', ahead(p, (k * Math.PI) / 2, p.w / 2 - 0.12), (k * Math.PI) / 2, 4); });
  const lawn = GARDEN.terraces[0]!;
  for (const [k, half, reach] of [[0, lawn.d / 2, lawn.w], [1, lawn.w / 2, lawn.d], [2, lawn.d / 2, lawn.w], [3, lawn.w / 2, lawn.d]] as const) for (const u of reach > 10 ? [-4, 0, 4] : [-2, 2]) edge(`lawn${k}${u}`, 'garden', ahead(lawn, (k * Math.PI) / 2, half - 0.12, u), (k * Math.PI) / 2, 3);
  const step = STEPS.find((s) => s.kind === 'library')!;
  for (const u of [-3.2, 3.2]) edge(`steps${u}`, 'library', ahead(step, step.yaw!, step.d / 2 - 0.12, u), step.yaw!, 3);
  PROPS.benches.forEach(([x, z, yaw], i) => { if (z > -90 && z < 105) edge(`bench${i}`, 'bench', ahead({ x, z }, yaw, 0.04), yaw, 2); });

  /** Room for a circle of friends on their feet. */
  const stand = (id: string, area: Area, x: number, z: number) => { const c = { x, z }; if (ring(c, 8, 0.9).every((s) => free(s)) && free(c)) add({ id, sort: 'stand', area, x: x + 1.6, z, yaw: 0, spots: ring(c, 5, 0.72) }); };
  // Beside the open door of each bus, past the nose of the first one. Only riders.ts sends people there.
  const [one, two] = BUSES.map(parkedPose) as [BusPose, BusPose], nose = fromBus(one, 5.4, 1.5), aside = fromBus(one, 4.4, 3), further = [fromBus(two, 4.4, 3), fromBus(one, -3.9, 3)];
  for (const b of BUSES) add({ id: `bus${b}`, sort: 'queue', area: 'bus', ...nose, yaw: 0, inside: b ? [...further, aside] : [aside], spots: Array.from({ length: 7 }, (_, i) => { const p = b ? two : one; return { ...fromBus(p, BUS.doorAt - i * 0.75, 1.95), yaw: p.yaw + (i ? 0 : -Math.PI / 2) }; }) });
  const f = CAFETERIA.front;
  for (const [u, o] of [[-15.5, 6], [-13, 3.4], [-12.6, 6.6], [-10, 5.2], [-6.5, 3.2], [-6.6, 6.8], [-3.5, 5.5], [-0.5, 3.4], [0, 7.4], [3, 8.5], [6.4, 9.6]] as const) { const p = ahead(f, f.yaw, o, u); stand(`plaza${u}`, 'cafeteria', p.x, p.z); }
  for (const [x, z] of [[28, 66], [47, 82], [54.5, 75], [62, 82.5], [69, 77.3], [78, 82]] as const) stand(`garden${x}`, 'garden', x, z);
  for (const [x, z] of [[-18.5, 5.5], [-12, 3.6], [-21, 10], [-9.5, 5.2]] as const) stand(`library${x}`, 'library', x, z);
  for (const [u, o] of [[-5, 4.6], [0, 5.4], [5, 5]] as const) { const p = fromShop(SHOPS[1], u, o); stand(`shops${u}`, 'shops', p.x, p.z); }
  for (const s of [-1, 1]) for (const u of [-8, -3, 3, 8]) {
    const spots = [-1.2, -0.4, 0.4, 1.2].map((d) => { const [x, z] = fromPitch(u + d, s * (PITCH.d / 2 + 2.2)); return { x, z, yaw: Math.atan2(PITCH.x - x, PITCH.z - z) }; }), [x, z] = fromPitch(u, s * (PITCH.d / 2 + 3.4)), at = { x, z };
    if (spots.every((q) => free(q)) && free(at)) add({ id: `pitch${s}${u}`, sort: 'watch', area: 'futsal', x: at.x, z: at.z, yaw: spots[1]!.yaw, spots });
  }
  return out;
}

/** The map people walk on, made once. */
export class Ways {
  nodes = makeNodes();
  places: Place[];
  private known = new Map<string, Path | null>();
  constructor() {
    const near = (p: Point) => this.nodes.map((n, i) => ({ n: i, cost: Math.hypot(n.x - p.x, n.z - p.z) })).filter((l) => l.cost < 32).sort((a, b) => a.cost - b.cost).slice(0, 26).filter((l) => clear(p, this.nodes[l.n]!)).slice(0, 6).map((l) => ({ n: l.n, cost: l.cost * 1.7 }));
    this.places = makePlaces().filter((p) => (p.links = near(p)).length > 0);
    // Keep what can be reached from the first hostel, and nothing on an island.
    const home = this.places.find((p) => p.area === 'hostel')!;
    this.places = this.places.filter((p) => p === home || this.path(home, p));
  }
  /** The way between two places: out of a door or in at one if they are doors. */
  path(a: Place, b: Place): Path | null {
    const key = `${a.id}>${b.id}`;
    if (!this.known.has(key)) this.known.set(key, this.find(a, b));
    return this.known.get(key)!;
  }
  private find(a: Place, b: Place): Path | null {
    const { nodes } = this, cost = new Float64Array(nodes.length).fill(Infinity), from = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length), end = new Map(b.links.map((l) => [l.n, l.cost]));
    for (const l of a.links) cost[l.n] = l.cost;
    let best = Infinity, last = -1;
    for (;;) {
      let n = -1;
      for (let i = 0; i < nodes.length; i++) if (!done[i] && cost[i]! < (n < 0 ? best : cost[n]!)) n = i;
      if (n < 0) break;
      done[n] = 1;
      const out = end.get(n);
      if (out !== undefined && cost[n]! + out < best) { best = cost[n]! + out; last = n; }
      for (const t of nodes[n]!.to) if (cost[n]! + t.cost < cost[t.n]!) { cost[t.n] = cost[n]! + t.cost; from[t.n] = n; }
    }
    const straight = Math.hypot(a.x - b.x, a.z - b.z), direct = straight * 1.5 < best && straight < 30 && clear(a, b);
    if (last < 0 && !direct) return null;
    const middle: Node[] = [];
    if (!direct) for (let n = last; n >= 0; n = from[n]!) middle.unshift(nodes[n]!);
    // Keep left, as on every road in India, so that groups pass each other.
    const kept = middle.map((p, i) => {
      const q = middle[i - 1] ?? a, r = middle[i + 1] ?? b, d = Math.hypot(r.x - q.x, r.z - q.z) || 1, off = p.wide > 1.5 ? p.wide - 1.1 : 0.45, to = { x: p.x + ((r.z - q.z) / d) * off, z: p.z - ((r.x - q.x) / d) * off };
      return clear(p, to, 0.4) ? to : p;
    });
    // Where moving over shut the way, the middle of the road is always open.
    const line = [{ x: a.x, z: a.z }, ...kept, { x: b.x, z: b.z }];
    for (let turn = 0; turn < 3; turn++) for (let i = 1; i < line.length; i++) if (!clear(line[i - 1]!, line[i]!)) { if (middle[i - 2]) line[i - 1] = middle[i - 2]!; if (middle[i - 1]) line[i] = middle[i - 1]!; }
    const walk = smooth(line);
    return measure([...(a.inside ?? []), ...walk, ...(b.inside ? [...b.inside].reverse() : [])]);
  }
}
let ways: Ways | undefined;
export const campusWays = () => (ways ??= new Ways());

// ---------------------------------------------------------------- who is where, when

export interface CrowdLook { cloth: number; jeans: number; skin: number; hair: number; bag: number; /** Bits: see WEAR. */ wear: number; tall: number; wide: number; head: number; /** Their own way of walking and standing, 0 to 1. */ style: number }
export const WEAR = { cap: 1, stripes: 2, checks: 4, bag: 8, specs: 16, kurta: 32, books: 64 } as const;
export const CLOTHS = 16, TROUSERS = 7, SKINS = 6, BAGS = 6;

export type Bit = { t0: number; t1: number } & (
  | { is: 'path'; path: Path; /** Where they stood before they set off. */ start?: Point; /** Metres walked at t0. */ s0: number; v: number; lat: number; /** They stop existing past this, inside a building. */ until: number; from: number; doing: 'walk' | 'hurry'; food: boolean }
  | { is: 'line'; a: Point; b: Point; doing: 'walk' | 'hurry'; food: boolean }
  | { is: 'spot'; at: Spot; doing: Doing; food: boolean }
  | { is: 'queue'; q: Queue; n: number });
export interface Member { id: number; look: CrowdLook; bits: Bit[] }
export interface Group { id: number; t0: number; t1: number; members: Member[]; /** 0 to 1: a device that shows part of the crowd takes the low ones. */ rank: number }
/** The people in one line today. `out` is when each has been served. */
export interface Queue { place: Place; came: number[]; out: number[] }

export interface Person { id: number; group: number; rank: number; look: CrowdLook; x: number; z: number; yaw: number; speed: number; doing: Doing; food: boolean; seat: boolean; /** Height of the floor they are on, for those in a bus: it carries them. */ floor?: number | undefined }

const STEP_UP = 900; // ms to move up one place in a line
export function personAt(m: Member, t: number, into: Person): boolean {
  const b = m.bits.find((q) => t < q.t1);
  if (!b || t < b.t0) return false;
  into.food = b.is !== 'queue' && b.food;
  into.seat = false;
  into.speed = 0;
  if (b.is === 'path') {
    const s = b.s0 + ((t - b.t0) / 1000) * b.v;
    if (s < b.from || s > b.until) return false;
    Object.assign(into, along(b.path, s, b.lat));
    const f = (s - b.s0) / 1.8;
    if (b.start && f < 1) { into.x += (b.start.x - into.x) * (1 - f); into.z += (b.start.z - into.z) * (1 - f); }
    into.speed = s > 0 && s < b.path.length ? b.v : 0;
    into.doing = into.speed ? b.doing : 'wait';
  } else if (b.is === 'line') {
    const f = (t - b.t0) / (b.t1 - b.t0), dx = b.b.x - b.a.x, dz = b.b.z - b.a.z;
    Object.assign(into, { x: b.a.x + dx * f, z: b.a.z + dz * f, yaw: Math.atan2(dx, dz), speed: (Math.hypot(dx, dz) / (b.t1 - b.t0)) * 1000, doing: b.doing });
  } else if (b.is === 'spot') Object.assign(into, { x: b.at.x, z: b.at.z, yaw: b.at.yaw, doing: b.doing, seat: !!b.at.seat });
  else {
    let place = 0, moving = false;
    for (let i = 0; i < b.n; i++) { const left = (b.q.out[i]! + STEP_UP - t) / STEP_UP; place += Math.max(0, Math.min(1, left)); moving ||= left > 0 && left < 1; }
    const { spots } = b.q.place, i = Math.min(spots.length - 1, Math.floor(place)), p = spots[i]!, q = spots[Math.min(spots.length - 1, i + 1)]!, f = place - i;
    Object.assign(into, { x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f, yaw: p.yaw, speed: moving ? 0.8 : 0, doing: moving ? 'walk' : (m.id + Math.floor(t / 11_000)) % 3 ? 'wait' : 'phone' });
  }
  return true;
}

const SIZES = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5], ROWS = [[0], [-0.42, 0.42], [-0.75, 0, 0.75], [-0.42, 0.42, -0.42, 0.42], [-0.75, 0, 0.75, -0.42, 0.42]], BACK = [[0], [0, 0], [0, 0.12, 0], [0, 0, 0.95, 0.95], [0, 0.12, 0, 1, 1]];
export type Kind = (typeof CROWD_HOURS)[number]['kind'];

interface Stop { areas: readonly Area[]; sorts: readonly Sort[]; ms: number }

/** Plans one part of the day. */
class Planner {
  groups: Group[] = [];
  private made = 0;
  private queues = new Map<Place, Queue>();
  private ways = campusWays();
  private rnd: Rnd;
  private dayStart: number;
  private seed: number;
  constructor(seed: number, dayStart: number) { this.seed = seed; this.rnd = dice(seed); this.dayStart = dayStart; for (const p of this.ways.places) p.busy = []; }

  private of(...areas: Area[]) { return this.ways.places.filter((p) => areas.includes(p.area)); }
  door(...areas: Area[]) { return pick(this.rnd, this.of(...areas).filter((p) => p.sort === 'door')); }

  private look(id: number, member: number, first: number): CrowdLook {
    const r = dice(id * 31 + member * 7 + 5), hair = Math.floor(r() * 3), wear = (hair !== 2 && r() < 0.1 ? WEAR.cap : 0) | (r() < 0.2 ? WEAR.stripes : r() < 0.2 ? WEAR.checks : 0) | (r() < 0.62 ? WEAR.bag : 0) | (r() < 0.24 ? WEAR.specs : 0) | (hair === 2 && r() < 0.55 ? WEAR.kurta : 0) | (r() < 0.22 ? WEAR.books : 0);
    // Friends never wear the same colour.
    return { cloth: (first + member * 5) % CLOTHS, jeans: Math.floor(r() * TROUSERS), skin: Math.floor(r() * SKINS), hair, bag: Math.floor(r() * BAGS), wear, tall: 0.92 + r() * 0.14 - (hair === 2 ? 0.03 : 0), wide: 0.93 + r() * 0.15, head: 0.95 + r() * 0.1, style: r() };
  }

  /** Somewhere of one of these kinds that is free for `n` people, `ms` long from when they get there. */
  private choose(from: Place, areas: readonly Area[], sorts: readonly Sort[], n: number, start: number, v: number, ms: number): { place: Place; path: Path; there: number } | undefined {
    const list = this.of(...areas).filter((p) => sorts.includes(p.sort) && p !== from && (p.sort === 'queue' || p.spots.length >= n));
    for (let tries = 0; tries < 14 && list.length; tries++) {
      const place = list.splice(Math.floor(this.rnd() * list.length), 1)[0]!, path = this.ways.path(from, place);
      if (!path) continue;
      const there = start + (path.length / v) * 1000 + 1500;
      if (place.sort === 'queue') {
        const q = this.queue(place), waiting = q.out.filter((o) => o > there - 12_000).length;
        if (waiting + n > place.spots.length || there < (q.came.at(-1) ?? 0) + 1500) continue;
        if (place.shop && !(isOpen(place.shop, this.dayStart + there) && isOpen(place.shop, this.dayStart + there + 120_000))) continue;
      } else if (place.busy.some(([a, b]) => there - 12_000 < b && there + ms + 12_000 > a)) continue;
      return { place, path, there };
    }
    return undefined;
  }
  private queue(place: Place) { const q = this.queues.get(place) ?? { place, came: [], out: [] }; this.queues.set(place, q); return q; }

  /** One outing of a group: out of `from` at `start`, to each stop in turn, and in at `to`, in a hurry if they are late. Gives the time before every decision, so that everybody's are taken in order, and returns when it is over. */
  private *outing(size: number, from: Place, start: number, stops: readonly Stop[], to: Place, leaveBy = Infinity, hurry = false): Generator<number, number> {
    const { rnd } = this, id = this.seed * 1000 + this.made++, first = Math.floor(rnd() * CLOTHS), v = 1.15 + rnd() * 0.35;
    const members: Member[] = Array.from({ length: size }, (_, i) => ({ id: id * 8 + i, look: this.look(id, i, first), bits: [] }));
    const lat = ROWS[size - 1]!, back = BACK[size - 1]!, room = (Math.max(...back) / 1.15) * 1000;
    let here = from, t = start, food = false, standing: Point[] | undefined;
    /** Everybody along a path, from where they stand to where they stop. */
    const go = (path: Path, end: Place, pace: 'walk' | 'hurry', speed: number) => {
      const from = standing;
      const t1 = t + (path.length / speed) * 1000 + room;
      members.forEach((m, i) => m.bits.push({ is: 'path', t0: t, t1, path, ...(from && { start: from[i]! }), s0: -back[i]!, v: speed, lat: lat[i]!, from: here.inside ? DEEP - HIDDEN : -Infinity, until: end.inside ? path.length - DEEP + HIDDEN : Infinity, doing: pace, food }));
      t = t1;
      here = end;
    };
    const over = (m: Member, a: Point, b: Point, t0: number, food = false) => { const d = Math.hypot(a.x - b.x, a.z - b.z), t1 = t0 + Math.max(200, (d / 1.1) * 1000); m.bits.push({ is: 'line', t0, t1, a, b, doing: 'walk', food }); return t1; };
    for (const stop of stops) {
      yield t;
      const found = this.choose(here, stop.areas, stop.sorts, size, t, v, stop.ms);
      if (!found || found.there + 40_000 > leaveBy) continue;
      const { place, path } = found;
      go(path, place, 'walk', v);
      const ends = members.map((_, i) => along(path, path.length, lat[i]!)), next: Point[] = [];
      let ready = t;
      if (place.sort === 'queue') {
        const q = this.queue(place), service = place.shop ? 20_000 : 24_000;
        members.forEach((m, i) => {
          const n = q.out.length, before = q.out.filter((o) => o > t).length, tail = place.spots[Math.min(place.spots.length - 1, before)]!, came = over(m, ends[i]!, tail, t), out = Math.max(came + 2000, q.out.at(-1) ?? 0) + service;
          q.came.push(came);
          q.out.push(out);
          m.bits.push({ is: 'queue', t0: came, t1: out, q, n });
          // Served: to one side of the line, until all of them are.
          const side = place.shop ? -Math.sign(toSide(place)) || 1 : i % 2 ? 1 : -1, wait = { ...ahead(place.spots[Math.min(2, place.spots.length - 1)]!, place.yaw, 0.35 + i * 0.35, side * 1.05), yaw: place.yaw + side * -1.2 }, meal = !place.shop || place.shop === 'momos', there = over(m, place.spots[0]!, wait, out, meal);
          m.bits.push({ is: 'spot', t0: there, t1: Infinity, at: wait, doing: i % 2 && !meal ? 'phone' : 'wait', food: meal });
          next.push(wait);
          ready = Math.max(ready, there + 1500);
        });
        food = !place.shop || place.shop === 'momos';
      } else {
        // Not worth another stop: they stay until it is time.
        const long = Math.max(30_000, leaveBy - t - stop.ms < 150_000 ? leaveBy - t : stop.ms), turn = Math.floor(rnd() * place.spots.length), chatty = size > 1;
        members.forEach((m, i) => {
          // A pair faces each other in a circle of five; friends sit side by side.
          const k = place.sort === 'stand' && size === 2 ? (turn + i * 2) % place.spots.length : place.sort === 'stand' ? (turn + i) % place.spots.length : Math.min(place.spots.length - 1, i + Math.floor((place.spots.length - size) / 2)), at = place.spots[k]!, there = over(m, ends[i]!, at, t, food);
          const quiet = !chatty || (i + turn) % 4 === 3, doing: Doing = at.seat ? (food ? 'sit-eat' : quiet ? 'sit-phone' : i % 2 ? 'sit' : 'sit-talk') : food ? 'eat' : quiet ? 'phone' : place.sort === 'watch' ? 'listen' : i % 2 ? 'listen' : 'talk';
          m.bits.push({ is: 'spot', t0: there, t1: Infinity, at, doing, food });
          next.push(at);
        });
        ready = t + long;
        place.busy.push([t, ready]);
        food = false;
      }
      t = ready;
      members.forEach((m, i) => { m.bits.at(-1)!.t1 = t + i * 260; });
      ({ t, from: standing } = this.leaving(members, next, place, lat, back, food));
    }
    const home = this.ways.path(here, to);
    if (home && here !== to) go(home, to, hurry ? 'hurry' : 'walk', hurry ? 2.5 : v);
    this.groups.push({ id, t0: start, t1: t, members, rank: rnd() });
    return t;
  }
  /** From where each of them is to their place in the group, ready to walk off. */
  private leaving(members: Member[], from: Point[], place: Place, lat: readonly number[], back: readonly number[], food: boolean) {
    let t = 0;
    const to: Point[] = [];
    members.forEach((m, i) => {
      const a = from[i]!, row = ahead(place, place.yaw, back[i]! * 0.8, lat[i]! * 0.7), b = free(row, 0.2) ? row : ahead(place, place.yaw, 0, lat[i]! * 0.4), t0 = m.bits.at(-1)!.t1, t1 = t0 + Math.max(200, (Math.hypot(a.x - b.x, a.z - b.z) / 1.1) * 1000);
      m.bits.push({ is: 'line', t0, t1, a, b, doing: 'walk', food });
      to.push(b);
      t = Math.max(t, t1);
    });
    members.forEach((m, i) => { const last = m.bits.at(-1)!; if (last.is === 'line' && last.t1 < t) m.bits.push({ is: 'spot', t0: last.t1, t1: t, at: { ...last.b, yaw: Math.atan2(last.b.x - last.a.x, last.b.z - last.a.z) }, doing: i % 2 && !food ? 'phone' : 'wait', food }); });
    return { t, from: to };
  }

  run(kind: Kind, from: number, to: number, people: number) {
    const { rnd } = this, plans: { t: number; plan: Generator<number, number | void> }[] = [];
    for (let left = people, slot = 0; left > 0; slot++) { const size = Math.min(left, pick(rnd, kind === 'lunch' ? SIZES.slice(2) : SIZES)); plans.push({ t: from, plan: kind === 'lunch' ? this.lunch(size, from, to) : this.day(kind, size, slot, from, to) }); left -= size; }
    while (plans.length) {
      const next = plans.reduce((a, b) => (b.t < a.t ? b : a)), { value, done } = next.plan.next();
      if (done) plans.splice(plans.indexOf(next), 1);
      else next.t = value as number;
    }
  }
  /** Out of class once, for as long as the break lasts, and back in at the same door. */
  private *lunch(size: number, from: number, to: number) {
    const { rnd } = this, start = from + rnd() * 4.3 * 60_000, home = this.door('class', 'class', 'class', 'library'), late = rnd(), min = () => (3 + rnd() * 6) * 60_000;
    yield start;
    const shop: Stop = { areas: ['shops'], sorts: ['queue'], ms: 0 }, idle = (): Stop => ({ areas: pick(rnd, [['garden', 'bench'], ['cafeteria'], ['library'], ['shops'], ['cafeteria'], ['garden']]), sorts: ['stand', 'seats', 'table'], ms: min() });
    const meal = (ms: number): Stop[] => [{ areas: ['cafeteria'], sorts: ['queue'], ms: 0 }, { areas: rnd() < 0.25 ? ['garden'] : ['cafeteria'], sorts: ['table', 'stand', 'seats'], ms }];
    // Some eat at once and others talk first, so the lines last; later on some go back for tea.
    const stops = Array.from({ length: 24 }, () => { const roll = rnd(); return roll < 0.4 ? meal(min()) : roll < 0.52 ? [shop] : [idle()]; }).flat();
    stops.splice(pick(rnd, [0, 0, 1, 2, 3]), 0, ...meal(min() + 240_000));
    yield* this.outing(size, home, start, stops, home, to - 15 * 60_000 + late * 11.5 * 60_000, late > 0.82);
  }
  /** One outing after another, by whoever happens to be out. */
  private *day(kind: Exclude<Kind, 'lunch'>, size: number, slot: number, from: number, to: number) {
    const { rnd } = this, ms = () => (2 + rnd() * 5) * 60_000;
    let t = from + rnd() * (kind === 'arrive' ? 90_000 : 150_000);
    for (let n = 0; t < to - (kind === 'late' ? 14 : 1) * 60_000; n++) {
      yield t;
      const roll = rnd();
      if (kind === 'arrive') t = yield* this.outing(size, roll < 0.45 ? this.door('gate') : this.door('hostel'), t, [], this.door('class', 'class', 'library'), Infinity, t > to - 8 * 60_000 && rnd() < 0.5);
      else if (kind === 'class') {
        const stops: Stop[] = roll < 0.5 ? [] : roll < 0.7 ? [{ areas: ['shops'], sorts: ['queue'], ms: 0 }] : [{ areas: pick(rnd, [['library'], ['garden', 'bench'], ['cafeteria']]), sorts: ['seats', 'stand', 'table'], ms: ms() }];
        t = yield* this.outing(size, this.door('class', 'library'), t, stops, this.door('class', 'library'), to - 180_000);
      } else if (kind === 'evening') {
        const spots: Omit<Stop, 'ms'>[] = [{ areas: ['futsal'], sorts: ['watch'] }, { areas: ['shops'], sorts: ['queue'] }, { areas: ['garden'], sorts: ['seats', 'stand'] }, { areas: ['bench', 'library', 'cafeteria'], sorts: ['seats', 'stand', 'table'] }];
        t = yield* this.outing(size, this.door('class', 'hostel'), t, [0, 1, 2].map((k) => ({ ...spots[(slot + n + k) % 4]!, ms: ms() + 120_000 })), this.door('hostel', 'gate'), to + 60_000);
      } else t = yield* this.outing(size, this.door('hostel', 'library'), t, roll < 0.6 ? [] : [{ areas: ['shops', 'garden', 'bench'], sorts: ['queue', 'seats', 'stand'], ms: ms() }], this.door('hostel', 'gate'), to - 120_000);
      t += 1000 + rnd() * (kind === 'late' ? 240_000 : 7000);
    }
  }
}
/** Which side of its counter a shop's line stands on. */
const toSide = (p: Place) => { const s = SHOPS.find((q) => q.id === p.shop)!, a = p.spots[0]!; return Math.cos(s.yaw) * (a.x - s.x) - Math.sin(s.yaw) * (a.z - s.z); };

const plans = new Map<string, Group[]>();
/** Everyone who is out in one part of a day (see istDay). Times are ms after midnight. */
export function crowdPlan(day: number, part: number): Group[] {
  const key = `${day} ${part}`, had = plans.get(key);
  if (had) return had;
  const { from, to, people, kind } = CROWD_HOURS[part]!, sunday = (day + 4) % 7 === 0, start = istStart(day), p = new Planner((day % 4096) * 16 + part, start);
  p.run(kind, from * 60_000, to * 60_000, Math.round(people * (sunday ? 0.25 : 1)));
  p.groups.sort((a, b) => a.t0 - b.t0);
  if (plans.size > 4) plans.delete(plans.keys().next().value!);
  plans.set(key, p.groups);
  return p.groups;
}

/** The parts of which day that have people out at a moment. A part runs on a little into the next. */
export function partsAt(now: number): { day: number; part: number }[] {
  const day = istDay(now), m = (now - istStart(day)) / 60_000;
  return CROWD_HOURS.flatMap((h, part) => (m >= h.from && m < h.to + 12 ? [{ day, part }] : []));
}
export function groupsAt(now: number, plan = crowdPlan): Group[] {
  const t = now - istStart(istDay(now));
  return partsAt(now).flatMap(({ day, part }) => plan(day, part).filter((g) => t >= g.t0 && t < g.t1));
}
/** Everyone in some groups at a moment, into `out`, whose objects are used again. Returns how many. */
export function peopleIn(groups: readonly Group[], now: number, out: Person[]): number {
  const t = now - istStart(istDay(now));
  let n = 0;
  for (const g of groups) for (const m of g.members) {
    const p = (out[n] ??= { id: 0, group: 0, rank: 0, look: m.look, x: 0, z: 0, yaw: 0, speed: 0, doing: 'walk', food: false, seat: false });
    if (!personAt(m, t, p)) continue;
    p.id = m.id;
    p.group = g.id;
    p.rank = g.rank;
    p.look = m.look;
    p.floor = undefined;
    n++;
  }
  return n;
}
