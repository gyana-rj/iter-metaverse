import { BACK_GATE, type Box, type Solid, type Vec2 } from './campusLayout.ts';
import { lineDistance } from './line.ts';

/** The Woods: a second place, far east of campus in the same coordinates, so a position alone says where someone is. */
const CX = 2000, HALF = 90;
export const WOODS_BOUNDS: Box = [CX - HALF, -HALF, CX + HALF, HALF];
export const inWoods = (x: number) => x > CX / 2;
/** Slower than on campus: the loop is 5 to 6 minutes at a walk. */
export const WOODS_WALK = 2.5;
export const WOODS_SPRINT = 5;

const at = (p: readonly (readonly [number, number])[]): Vec2[] => p.map(([u, v]) => [CX + u, v]);
/** Smooth curve through the points, one step about every 1.5 m. */
function curve(points: readonly Vec2[], closed = false): Vec2[] {
  const out: Vec2[] = [], n = points.length, get = (i: number) => (closed ? points[(i + n) % n]! : points[Math.max(0, Math.min(n - 1, i))]!);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)], steps = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.5);
    const k = (t: number, j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
    for (let s = 0; s < steps; s++) out.push([k(s / steps, 0), k(s / steps, 1)]);
  }
  out.push(closed ? out[0]! : points[n - 1]!);
  return out;
}

/** Meadow, forest entrance, Pine Hall, stream, clearing, hut and back to the meadow. */
export const LOOP = curve(at([
  [-64, 30], [-53, 20], [-49, 6], [-60, -8], [-77, -16], [-79, -34], [-64, -42], [-70, -60], [-54, -74], [-38, -64], [-43, -46], [-28, -36], [-14, -48], [-20, -66], [-4, -77],
  [14, -68], [11, -50], [25, -39], [42, -50], [58, -68], [74, -58], [67, -42], [55, -33], [54, -22], [54, -8], [50, 6], [40, 18], [38, 34], [48, 48], [66, 54], [77, 68], [62, 79], [42, 72], [30, 60], [18, 68], [14, 82],
  [-6, 82], [-14, 68], [-4, 50], [-20, 40], [-34, 52], [-34, 72], [-52, 78], [-62, 62], [-54, 46],
]), true);
export const TRAILS = [
  curve(at([[-88, 30], [-76, 31], [-64, 30]])), // in from the gate
  curve(at([[-28, -36], [-24, -22], [-10, -14], [-2, -3]])), // to the spring
  curve(at([[50, 6], [64, 5], [74, 11], [83, 8]])), // to the overlook
  curve(at([[-52.2, 18.8], [-49, 20.7], [-45.2, 22]])), // to the campsite
] as const;
export const PATH_WIDTH = 2.4;
export const pathDistance = (x: number, z: number) => Math.min(lineDistance(x, z, LOOP), ...TRAILS.map((t) => lineDistance(x, z, t)));

/** From the spring, under the bridge and out through the valley in the east. */
export const STREAM = curve(at([[2, 2], [14, -3], [26, -12], [40, -17], [54, -15], [68, -12], [82, -17], [100, -14], [125, -20], [150, -16]]));
export const WATER_WIDTH = 4.4;
/** Water height, falling gently from the spring. */
export const waterLevel = (x: number) => 3.2 - Math.max(0, Math.min(150, x - CX)) * 0.008;

const { sin, cos, min, max, hypot } = Math;
export const smooth = (a: number, b: number, x: number) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const round = (n: number) => Math.round(n * 100) / 100;

export const CLEARING = { x: CX + 58, z: 28, r: 18 };
export const MEADOW = { x: CX - 71, z: 30, r: 17 };
export const HUT = { x: CX + 1, z: 67, w: 5.4, d: 4.4, r: 8 };
export const PINE_HALL = { x: CX - 45, z: -52, rx: 42, rz: 32 };
export const inHall = (x: number, z: number) => hypot((x - PINE_HALL.x) / PINE_HALL.rx, (z - PINE_HALL.z) / PINE_HALL.rz) < 1;

/** The campsite, with its fire in the middle. No tree stands within `r`; `y` is the height of its levelled ground. */
export const CAMP = { x: CX - 43, z: 24, r: 7.5, y: 3.64 };

/** Ground height anywhere in or around the woods. The only one: server, client and models all stand on it. */
export function woodsHeight(x: number, z: number): number {
  const u = x - CX;
  let h = 4.6 + 1.5 * sin(u * 0.047 + 0.8) * cos(z * 0.041) + 0.8 * sin(u * 0.021 - z * 0.063 + 2) + 0.28 * sin(u * 0.17 + z * 0.11) * sin(z * 0.15 - 1);
  h += 2 * (1 - smooth(4, 19, hypot(x - CLEARING.x, z - CLEARING.z))); // the low rise under the great trees
  h = mix(4.4, h, smooth(3, 9, hypot(x - HUT.x, z - HUT.z)));
  h = mix(4 + 0.12 * sin(u * 0.3) * cos(z * 0.27), h, smooth(10, 26, hypot(x - MEADOW.x, z - MEADOW.z)));
  h = mix(CAMP.y + 0.03 * sin(u * 0.9) * cos(z * 0.8), h, smooth(6, 12.5, hypot(x - CAMP.x, z - CAMP.z)));
  // Beyond the bounds the hills close in, except in the east, where the ground falls away into the valley.
  const out = hypot(max(0, Math.abs(u) - HALF), max(0, Math.abs(z) - HALF)), valley = u > 0 ? 1 - smooth(26, 62, Math.abs(z + 8)) : 0;
  h += 17 * (1 - valley) * smooth(1, 58, out) - 17 * valley * smooth(0, 38, out) + (1 - valley) * smooth(0, 12, out) * 1.6;
  const d = lineDistance(x, z, STREAM), water = waterLevel(x) - valley * 17 * smooth(0, 38, out);
  return d < 17 ? mix(water + mix(-0.45, 0.8, smooth(1.4, 5, d)), h, smooth(5, 17, d)) : h;
}

/** Along z, because colliders are upright boxes. */
export const BRIDGE = { x: CX + 54, z: -15, w: 2.2, len: 11, deck: round(waterLevel(CX + 54) + 0.86) };

/** Lengths of rail along z that lead on to the bridge. */
export const RAILS = [{ x: CX + 56.1, z: -5.6 }, { x: CX + 52, z: -24.6 }] as const;

export type TreeKind = 'pine' | 'pine_old' | 'spruce' | 'spruce_young' | 'dead_tree' | 'giant' | 'broad_a' | 'broad_b';
export interface Tree { kind: TreeKind; x: number; z: number; yaw: number; scale: number; /** Trunk radius at the ground. */ r: number }
/** Trunk radius of each model at scale 1, as built in assets/blender/. */
export const TRUNK: Record<TreeKind, number> = { pine: 0.24, pine_old: 0.55, spruce: 0.26, spruce_young: 0.1, dead_tree: 0.42, giant: 0.95, broad_a: 0.13, broad_b: 0.15 };

/** Same numbers for the same cell on every machine, and one odd cell never disturbs the next. */
export function cellRandom(i: number, j: number, seed: number) {
  let s = (Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 2246822519)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** One jittered spot per square of `step` metres over the woods and `margin` metres round it. */
export function scatter(step: number, seed: number, margin: number, visit: (x: number, z: number, rnd: () => number) => void) {
  const n = Math.ceil((HALF + margin) / step);
  for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
    const rnd = cellRandom(i, j, seed);
    visit(round(CX + (i + 0.12 + rnd() * 0.76) * step), round((j + 0.12 + rnd() * 0.76) * step), rnd);
  }
}

export interface Lamp { x: number; z: number; yaw: number }
/** Old lamps beside the path, `yaw` facing it: steps along the loop and which side they stand on. */
export const LAMPS: readonly Lamp[] = ([[6, 1], [34, -1], [76, 1], [128, -1], [178, 1], [226, -1], [272, 1], [300, 1], [346, -1], [392, 1], [432, 1], [478, -1]] as const).map(([i, side]) => {
  const k = i % (LOOP.length - 1), [ax, az] = LOOP[k]!, [bx, bz] = LOOP[k + 1]!, l = hypot(bx - ax, bz - az), nx = (-(bz - az) / l) * side, nz = ((bx - ax) / l) * side;
  return { x: round(ax + nx * 1.75), z: round(az + nz * 1.75), yaw: round(Math.atan2(-nx, -nz)) };
});

const tree = (kind: TreeKind, x: number, z: number, scale: number, yaw: number): Tree => ({ kind, x, z, yaw: round(yaw), scale: round(scale), r: round(TRUNK[kind] * scale) });
/** The two great trees with the dead one between them, and a few old pines that frame the forest entrance. */
const PLACED: readonly Tree[] = [
  tree('giant', CX + 55, 35, 1, 0.4), tree('giant', CX + 66, 26, 0.94, 2.6), tree('dead_tree', CX + 61, 31.5, 0.9, 1.1),
  tree('pine_old', CX - 53.6, 14, 1.1, 0.5), tree('pine_old', CX - 46.2, 11.4, 0.95, 2.2), tree('pine_old', CX - 53.4, 3.6, 0.9, 4), tree('pine_old', CX - 46.8, -0.6, 1.05, 5.1), tree('pine_old', CX - 60.4, -2.8, 0.95, 1.4), tree('pine_old', CX - 61, -13.6, 1, 3.3),
  // Four pines round the camp, which hold up its string lights.
  tree('pine', CAMP.x - 5.2, CAMP.z - 6.2, 0.95, 0.4), tree('pine', CAMP.x + 6.2, CAMP.z - 5.4, 1.05, 2), tree('pine', CAMP.x + 5.9, CAMP.z + 6, 1, 3.5), tree('pine', CAMP.x - 6.3, CAMP.z + 5.2, 0.9, 5),
];
export const LIGHT_TREES = PLACED.slice(-4);

function plant(): Tree[] {
  const trees = [...PLACED];
  const free = (x: number, z: number, gap: number) => PLACED.every((t) => hypot(t.x - x, t.z - z) > t.r + gap);
  const open = (x: number, z: number, r: number) =>
    pathDistance(x, z) > PATH_WIDTH / 2 + 0.75 + r && lineDistance(x, z, STREAM) > 4.6 + r && hypot(x - CLEARING.x, z - CLEARING.z) > CLEARING.r && hypot(x - HUT.x, z - HUT.z) > HUT.r && hypot(x - CAMP.x, z - CAMP.z) > CAMP.r + 0.5 && !hides(x, z)
    && hypot(x - MEADOW.x, (z - MEADOW.z) * 0.95) > MEADOW.r && !(x < MEADOW.x && Math.abs(z - MEADOW.z) < 13) && free(x, z, r > 1.5 ? 5 : 2.2);
  // Nothing stands between the middle of the meadow and the camp fire, so its glow shows from there.
  const hides = (x: number, z: number) => lineDistance(x, z, [[MEADOW.x, MEADOW.z], [CAMP.x, CAMP.z]]) < 2.6;
  const outside = (x: number, z: number) => Math.abs(x - CX) > HALF - 1 || Math.abs(z) > HALF - 1;
  // Pine Hall: slim trunks close together. Everywhere else: spruces first, with pines, leafy trees near the water and a few dead ones.
  scatter(2.75, 11, 0, (x, z, rnd) => { if (inHall(x, z) && !outside(x, z) && rnd() < 0.86 && open(x, z, 0.3)) trees.push(tree('pine', x, z, 0.8 + rnd() * 0.45, rnd() * 6.28)); });
  scatter(4.3, 12, 52, (x, z, rnd) => {
    const k = rnd(), size = rnd(), yaw = rnd() * 6.28, far = outside(x, z);
    if (inHall(x, z) || (far && k > 0.8) || (x > CX + 82 && x < CX + 118 && Math.abs(z + 1) < 15)) return; // nothing hides the valley from the overlook
    const wet = lineDistance(x, z, STREAM) < 15 || LAMPS.some((l) => hypot(l.x - x, l.z - z) < 11), edge = hypot(x - MEADOW.x, z - MEADOW.z) < 34;
    const kind: TreeKind = wet && k < 0.5 ? (k < 0.25 ? 'broad_a' : 'broad_b') : edge ? (k < 0.74 ? 'spruce' : 'spruce_young') : k < 0.42 ? 'spruce' : k < 0.58 ? 'spruce_young' : k < 0.76 ? 'pine' : k < 0.83 ? 'pine_old' : k < 0.9 ? 'broad_a' : k < 0.95 ? 'broad_b' : 'dead_tree';
    const scale = kind === 'dead_tree' ? 0.4 + size * 0.35 : kind === 'pine_old' ? 0.7 + size * 0.35 : 0.72 + size * 0.5;
    if (open(x, z, kind === 'spruce' ? 2.2 * scale : TRUNK[kind])) trees.push(tree(kind, x, z, scale, yaw));
  });
  // Young trees fill the edge of the meadow, so it faces a wall of mixed heights.
  scatter(3.1, 13, 0, (x, z, rnd) => {
    const d = hypot(x - MEADOW.x, (z - MEADOW.z) * 0.95);
    if (d > MEADOW.r - 1 && d < MEADOW.r + 5 && rnd() < 0.5 && !outside(x, z) && pathDistance(x, z) > 2.7 && !hides(x, z) && x > MEADOW.x - 8 && trees.every((t) => hypot(t.x - x, t.z - z) > 1.8)) trees.push(tree('spruce_young', x, z, 0.5 + rnd() * 0.75, rnd() * 6.28));
  });
  return trees;
}
export const TREES: readonly Tree[] = plant();

export interface Item { kind: 'rock_a' | 'rock_b' | 'log' | 'roots'; x: number; z: number; yaw: number; scale: number }
/** Rocks along the stream and here and there; the big ones are solid. */
function strew(): Item[] {
  const out: Item[] = [];
  scatter(2.4, 21, 34, (x, z, rnd) => {
    const d = lineDistance(x, z, STREAM), chance = d < 4.6 ? 0.42 : d < 8 ? 0.14 : 0.016, scale = d < 1.6 ? 0.25 + rnd() * 0.4 : 0.3 + rnd() * 0.75;
    if (rnd() < chance && pathDistance(x, z) > PATH_WIDTH / 2 + 0.4 + scale && hypot(x - CAMP.x, z - CAMP.z) > CAMP.r + scale && (Math.abs(x - BRIDGE.x) > 2.4 || Math.abs(z - BRIDGE.z) > 7) && TREES.every((t) => hypot(t.x - x, t.z - z) > t.r + scale))
      out.push({ kind: rnd() < 0.5 ? 'rock_a' : 'rock_b', x, z, yaw: round(rnd() * 6.28), scale: round(scale) });
  });
  return out;
}
export const ROCKS: readonly Item[] = strew();
/** Fallen trunks lie along x or z, so an upright box fits them. `len` is the model's length at scale 1. */
export const LOG = { len: 6.4, r: 0.36 };
export const LOGS: readonly Item[] = ([[-44.5, 15.8, 0], [-68, -25, 1], [-30, -50, 0], [18, -58, 1], [35, -30, 0], [31, 40, 1], [60, 64, 0], [-24, 58, 1], [-3, -20, 0]] as const)
  .map(([u, z, turned]) => ({ kind: 'log', x: CX + u, z, yaw: turned ? Math.PI / 2 : 0, scale: 1 }));

export type CampModel = 'fire_ring' | 'bench' | 'tent_open' | 'tent_blue' | 'tent_green' | 'table' | 'cool_box' | 'speaker' | 'firewood' | 'rug' | 'backpack' | 'backpack_red' | 'camp_sign';
/** What stands at the camp: metres from the fire, which way it faces and, if it is solid, its width, depth and height. */
export const CAMP_ITEMS: readonly { model: CampModel; dx: number; dz: number; yaw: number; up?: number; solid?: readonly [w: number, d: number, h: number] }[] = [
  { model: 'fire_ring', dx: 0, dz: 0, yaw: 0, solid: [1.3, 1.3, 0.7] },
  // Taller than they look, so that nobody stands on a bench: people sit there.
  ...[0, 1, 2, 3].map((k) => ({ model: 'bench' as const, dx: round(sin((k * Math.PI) / 2) * 2.6), dz: round(cos((k * Math.PI) / 2) * 2.6), yaw: round((k * Math.PI) / 2 + Math.PI), solid: [2.1, 0.5, 0.8] as const })),
  { model: 'tent_open', dx: 4.1, dz: -4.1, yaw: -Math.PI / 4, solid: [2.2, 2.6, 1.4] },
  { model: 'tent_blue', dx: 4.1, dz: 4.1, yaw: (-3 * Math.PI) / 4, solid: [2.2, 2.6, 1.4] },
  { model: 'tent_green', dx: -4.1, dz: 4.1, yaw: (3 * Math.PI) / 4, solid: [2.2, 2.6, 1.4] },
  { model: 'table', dx: -0.7, dz: -4.7, yaw: 0, solid: [1.2, 0.6, 0.75] },
  { model: 'cool_box', dx: 0.75, dz: -4.75, yaw: 0.15, solid: [0.66, 0.42, 0.75] },
  { model: 'speaker', dx: 0.75, dz: -4.75, yaw: 0.05, up: 0.44 },
  { model: 'firewood', dx: -4.8, dz: 0.9, yaw: Math.PI / 2, solid: [1.3, 0.6, 0.7] },
  { model: 'rug', dx: -2.15, dz: 2.15, yaw: Math.PI / 4 },
  { model: 'backpack', dx: 1.75, dz: -5, yaw: -0.3 }, { model: 'backpack_red', dx: -1.4, dz: 2.75, yaw: 2.7 }, { model: 'backpack_red', dx: 5.2, dz: 1.7, yaw: -1.9 },
  { model: 'camp_sign', dx: -7.1, dz: -2, yaw: -1.95, solid: [0.3, 0.3, 1.6] },
];
/** A turned rectangle as upright squares, because colliders cannot turn. */
function turned(x: number, z: number, yaw: number, [w, d, h]: readonly [number, number, number]): Solid[] {
  const side = min(w, d, 0.8), nx = Math.ceil(w / side), nz = Math.ceil(d / side), top = round(CAMP.y + h), out: Solid[] = [], half = side / 2;
  if (Math.abs(sin(2 * yaw)) < 0.05) { const [a, b] = Math.abs(sin(yaw)) > 0.5 ? [d / 2, w / 2] : [w / 2, d / 2]; return [[x - a, z - b, x + a, z + b, top]]; }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = nx > 1 ? (i / (nx - 1) - 0.5) * (w - side) : 0, b = nz > 1 ? (j / (nz - 1) - 0.5) * (d - side) : 0, px = x + a * cos(yaw) + b * sin(yaw), pz = z - a * sin(yaw) + b * cos(yaw);
    out.push([px - half, pz - half, px + half, pz + half, top]);
  }
  return out;
}

const TALL = 40;
const post = (x: number, z: number, half: number): Solid => [x - half, z - half, x + half, z + half, TALL];
const { x: BX, z: BZ, w: BW, len: BL, deck } = BRIDGE;
/** Upright boxes, like the campus colliders. Trunks and rocks are square ones that fit inside the round shape. */
export const WOODS_SOLIDS: readonly Solid[] = [
  ...TREES.filter((t) => Math.abs(t.x - CX) < HALF + 1 && Math.abs(t.z) < HALF + 1).map((t) => post(t.x, t.z, t.r * 0.8)),
  ...LAMPS.map((l) => post(l.x, l.z, 0.08)),
  ...ROCKS.filter((r) => r.scale > 0.55).map((r): Solid => [r.x - r.scale * 0.6, r.z - r.scale * 0.6, r.x + r.scale * 0.6, r.z + r.scale * 0.6, round(woodsHeight(r.x, r.z) + r.scale * 0.7)]),
  ...LOGS.map((l): Solid => { const a = LOG.len / 2, b = LOG.r * 0.9, [w, d] = l.yaw ? [b, a] : [a, b]; return [l.x - w, l.z - d, l.x + w, l.z + d, round(woodsHeight(l.x, l.z) + LOG.r * 1.7)]; }),
  ...CAMP_ITEMS.flatMap((i) => (i.solid ? turned(CAMP.x + i.dx, CAMP.z + i.dz, i.yaw, i.solid) : [])),
  [HUT.x - HUT.w / 2, HUT.z - HUT.d / 2, HUT.x + HUT.w / 2, HUT.z + HUT.d / 2, TALL],
  [BX - BW / 2, BZ - BL / 2, BX + BW / 2, BZ + BL / 2, deck],
  ...RAILS.map((r): Solid => [r.x - 0.08, r.z - 3, r.x + 0.08, r.z + 3, TALL]),
  ...[-1, 1].map((s): Solid => [BX + (s * BW) / 2 - 0.06, BZ - BL / 2, BX + (s * BW) / 2 + 0.06, BZ + BL / 2, TALL]),
];

/** The woods side of the Back Gate, in the middle of the west edge. */
export const WOODS_GATE = { x: CX - HALF + 1.6, z: 30, yaw: Math.PI / 2 };
/** The open leaf: the half of the Back Gate on the scooter side. `s` is metres along the gate from its middle. */
export const OPEN_LEAF = { s: -BACK_GATE.opening / 4, half: BACK_GATE.opening / 4 - 0.35 };
const gs = sin(BACK_GATE.yaw), gc = cos(BACK_GATE.yaw);
/** Metres out from the gate towards campus, and along it. */
export const fromBackGate = (x: number, z: number) => ({ out: (x - BACK_GATE.x) * gs + (z - BACK_GATE.z) * gc, along: (x - BACK_GATE.x) * gc - (z - BACK_GATE.z) * gs });
const beforeGate = (out: number, s: number) => ({ x: BACK_GATE.x + gs * out + gc * s, z: BACK_GATE.z + gc * out - gs * s });
/** Where you come out on each side, and which way you face. */
export const TO_CAMPUS = { ...beforeGate(4, OPEN_LEAF.s), yaw: BACK_GATE.yaw };
/** Fast travel stops here, facing the gate: also the way out of the woods. */
export const BACK_GATE_STOP = { ...beforeGate(9.5, OPEN_LEAF.s), yaw: BACK_GATE.yaw };
export const TO_WOODS = { x: WOODS_GATE.x + 6.6, z: WOODS_GATE.z, yaw: Math.PI / 2 };
/** True on the line between the two places. */
export function atCrossing(x: number, z: number): boolean {
  if (inWoods(x)) return x < WOODS_GATE.x + 0.3 && Math.abs(z - WOODS_GATE.z) < 3.6;
  const { out, along } = fromBackGate(x, z);
  return Math.abs(out) < 0.8 && Math.abs(along - OPEN_LEAF.s) < BACK_GATE.opening / 4;
}
