import { AREAS, BOUNDS, BUILDINGS, COLLIDERS, GARDEN, GATE, PROPS, RELIC_SPAWNS, ROADS, ZONES, lineDistance, type Prop, type Road, type Vec2 } from '@iter/shared';
import { contains } from './geo.ts';
import { random } from './labels.ts';

/** Scenery only, worked out from the map: none of it is solid, so none of it may stand where people walk or ride. */
export const PAD = 2.3; // radius of the paved circle where a footpath ends
const PATH = 1.4, APART = 30, REACH = 34;
/** Room kept free beside roads and in front of doors. */
const VERGE = 0.7, DOOR = 3;

const edge = (poly: readonly Vec2[], x: number, z: number) => (contains(poly, x, z) ? 0 : lineDistance(x, z, [...poly, poly[0]!]));
const roadside = (x: number, z: number) => Math.min(...ROADS.map((r) => lineDistance(x, z, r.points) - r.width / 2));
const [X0, Z0, X1, Z1] = BOUNDS;

/** True if a circle on the ground touches nothing the map already put there. Roads are left to the caller. */
export function clearLawn(x: number, z: number, r: number) {
  if (x < X0 + r + 1 || x > X1 - r - 1 || z < Z0 + r + 1 || z > Z1 - r - 1) return false;
  if (Math.abs(x - GATE.x) < 13 && z > GATE.z - 34 && z < GATE.z + 3) return false; // keeps the gate in plain view
  const off = ([px, pz]: readonly number[], gap: number) => Math.hypot(px! - x, pz! - z) > r + gap;
  return ZONES.every((q) => off([q.x, q.z], DOOR)) && RELIC_SPAWNS.every((q) => off(q, 1))
    && [...PROPS.trees, ...PROPS.palms].every((q) => off(q, 0.5)) && [...PROPS.lamps, ...PROPS.bollards, ...PROPS.rings].every((q) => off(q, 0.3))
    && PROPS.benches.every((q) => off(q, 1.1)) && PROPS.scooters.every((q) => off(q, 1.2)) && PROPS.buses.every((q) => off(q, 4.6))
    && COLLIDERS.every(([a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - z, 0, z - d)) > r + 0.6)
    && AREAS.every((a) => edge(a.polygon, x, z) > r + 0.5) && BUILDINGS.every((b) => edge(b.polygon, x, z) > r + 1);
}

/** Closest point on a line. */
function nearest(x: number, z: number, line: readonly Vec2[]): Vec2 {
  let best: Vec2 = line[0]!, far = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!, dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), p: Vec2 = [ax + dx * t, az + dz * t], d = Math.hypot(p[0] - x, p[1] - z);
    if (d < far) { far = d; best = p; }
  }
  return best;
}

export interface Spot { x: number; z: number; /** Faces back down the path. */ yaw: number }
export interface Lawns { pads: Spot[]; paths: Road[]; benches: Prop[]; bins: Prop[]; boards: Prop[]; cycles: Prop[]; shrubs: Prop[]; beds: Prop[] }

/** Paved circles spread over the empty lawns, each joined to the nearest road or to another circle by a gently bent footpath. */
function plan(): Lawns {
  const rnd = random(71), out: Lawns = { pads: [], paths: [], benches: [], bins: [], boards: [], cycles: [], shrubs: [], beds: [] };
  const sites: { x: number; z: number; road: number }[] = [];
  for (let x = X0 + 5; x < X1 - 5; x += 2.5) for (let z = Z0 + 5; z < Z1 - 5; z += 2.5) {
    const road = roadside(x, z);
    if (road > PAD + 2.5 && clearLawn(x, z, PAD + 0.9)) sites.push({ x, z, road });
  }
  sites.sort((a, b) => a.road - b.road);
  const join = (x: number, z: number): Vec2[] | undefined => {
    const ends = [...ROADS.map((r) => ({ at: nearest(x, z, r.points), pad: false })), ...out.pads.map((p) => ({ at: [p.x, p.z] as Vec2, pad: true }))]
      .map((e) => ({ ...e, d: Math.hypot(e.at[0] - x, e.at[1] - z) })).filter((e) => e.d < REACH).sort((a, b) => a.d - b.d);
    for (const { at: [ex, ez], d } of ends.slice(0, 4)) for (const bend of [0.12, -0.12, 0]) {
      const line = Array.from({ length: 9 }, (_, i): Vec2 => { const t = i / 8, s = Math.sin(t * Math.PI) * bend; return [x + (ex - x) * t - (ez - z) * s, z + (ez - z) * t + (ex - x) * s]; });
      // Only its last step may touch a road, and only the one it leads to.
      const free = Array.from({ length: Math.ceil(d * 2) }, (_, i) => { const t = (i / Math.ceil(d * 2)) * 8, k = Math.min(7, Math.floor(t)), f = t - k; return [line[k]![0] + (line[k + 1]![0] - line[k]![0]) * f, line[k]![1] + (line[k + 1]![1] - line[k]![1]) * f] as const; });
      if (free.every(([px, pz]) => clearLawn(px, pz, PATH / 2) && (roadside(px, pz) > PATH / 2 || Math.hypot(px - ex, pz - ez) < 5))) return line;
    }
    return undefined;
  };
  for (let grown = true; grown;) {
    grown = false;
    for (const { x, z } of sites) {
      if (out.pads.some((p) => Math.hypot(p.x - x, p.z - z) < APART)) continue;
      const line = join(x, z);
      if (!line) continue;
      out.pads.push({ x, z, yaw: Math.atan2(line[1]![0] - x, line[1]![1] - z) });
      out.paths.push({ id: `lawn/${out.pads.length}`, kind: 'path', width: PATH, points: line });
      grown = true;
    }
  }
  const taken: { x: number; z: number; r: number }[] = [];
  /** Adds something if its spot is free of the map, of every footpath and of what was added before. */
  const put = (list: Prop[], x: number, z: number, yaw: number, size: number, r: number, onPad = false) => {
    if (!clearLawn(x, z, r) || roadside(x, z) < r + VERGE || taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r)) return;
    if (out.paths.some((p) => lineDistance(x, z, p.points) < PATH / 2 + r) || (!onPad && out.pads.some((p) => Math.hypot(p.x - x, p.z - z) < PAD + r * 0.8))) return;
    taken.push({ x, z, r });
    list.push([x, z, yaw, size]);
  };
  out.pads.forEach((p, i) => {
    /** `side` to the right of someone looking down the path, `ahead` towards it. */
    const at = (side: number, ahead: number): Vec2 => [p.x - Math.cos(p.yaw) * side + Math.sin(p.yaw) * ahead, p.z + Math.sin(p.yaw) * side + Math.cos(p.yaw) * ahead];
    // Benches face the middle of the circle.
    for (const turn of i % 3 ? [2.35, -2.35] : [Math.PI]) {
      const x = p.x + Math.sin(p.yaw + turn) * 1.55, z = p.z + Math.cos(p.yaw + turn) * 1.55;
      put(out.benches, x, z, p.yaw + turn + Math.PI, 1, 0.75, true);
    }
    put(out.bins, ...at(1.85, 0.25), p.yaw + Math.PI / 2, 1, 0.32, true);
    if (i % 3 === 0) put(out.boards, ...at(-3.3, 0.4), p.yaw - 0.5, 1, 1);
    if (i % 3 !== 1) put(out.beds, ...at(0, -PAD - 0.85), p.yaw, 1, 0.9);
    for (const [side, ahead] of [[2.4, -2.4], [-2.4, -2.4], [3.4, -1], [-3.3, -0.9]] as const) if (rnd() < 0.8) put(out.shrubs, ...at(side, ahead), rnd() * 6.28, 0.8 + rnd() * 0.45, 0.7);
    // Half way along every other path that starts at a road: a row of cycles, side by side.
    const line = out.paths[i]!.points, [ax, az] = line[5]!, [bx, bz] = line[6]!, len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
    if (i % 2 === 0) for (let k = 0; k < 5; k++) {
      const s = PATH / 2 + 1.15, along = (k - 2) * 0.62;
      put(out.cycles, ax + dx * along - dz * s, az + dz * along + dx * s, Math.atan2(-dz, dx) + (rnd() - 0.5) * 0.12, 1, 0.3);
    }
  });
  return out;
}
export const LAWNS = plan();
/** Every way across grass: grass and leaves keep off them, and earth shows along their edges. */
export const WAYS: readonly Road[] = [...ROADS, ...LAWNS.paths];

/** Brick planters either side of the way up the garden terraces, clear of the walk. */
export const PLANTERS: readonly Vec2[] = [35.2, 37.8, 42.2, 44.8].map((x) => [x, 75.3]);
const CORNERS: Vec2[] = [[55.5, 73.4], [68.2, 72.2], [72, 77], [61, 85.5], [45, 65.6]];
/** A fifth number is the height of the soil. */
export const SHRUBS: readonly (readonly [...Prop, y?: number])[] = [
  ...PLANTERS.flatMap(([x, z], i) => [[x - 0.55, z, i, 0.72, 0.42], [x + 0.5, z, i + 2, 0.8, 0.42]] as const),
  ...CORNERS.map(([x, z], i) => [x, z, i * 1.3, 0.95] as const), ...LAWNS.shrubs.filter((_, i) => i % 3),
];
export const BOUGAINVILLEA: readonly Prop[] = [...CORNERS.map(([x, z], i) => [x + 1.05, z + 0.4, i * 2.1, 0.75] as const), ...LAWNS.shrubs.filter((_, i) => i % 3 === 0)];
const { statue } = GARDEN;
export const BEDS: readonly Prop[] = [[statue.x, statue.z + statue.d / 2 + 0.7, 0, 1], ...LAWNS.beds];
