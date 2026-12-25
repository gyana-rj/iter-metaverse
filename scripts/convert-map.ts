// Converts the raw OSM extract into packages/shared/src/campusLayout.ts.
// Also writes neighbours.ts beside it: houses outside the wall, for the view only.
// Fails loudly if a required polygon is missing or a hand-placed landmark hits something real.
// Usage: node scripts/convert-map.ts [overrides.geojson] [output.ts]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

type Vec2 = [number, number];
type Box = [minX: number, minZ: number, maxX: number, maxZ: number];
type Solid = [...Box, height: number];
interface Rect { x: number; z: number; w: number; d: number; yaw?: number }
interface Slab extends Rect { h: number }

/* ------------------------------------------------------------------ *
 *  TUNING: landmarks missing from OSM. Units are game metres.         *
 *  Rects are centre x, centre z, width (x), depth (z).                *
 * ------------------------------------------------------------------ */
const PROCEDURAL = {
  gate: {
    x: -23.5,
    z: -99.5,
    opening: 8.4,
    pillar: 1.6,
    depth: 3.2,
    height: 6.4,
    sign: "ITER, SIKSHA 'O' ANUSANDHAN UNIVERSITY",
    tower: { x: -34.2, z: -99.5, base: 7.6, height: 17 },
    booths: [[-16.6, -94.6], [-31.5, -91.2]] as Vec2[],
    barricades: [[-26.6, -104], [-20.2, -104]] as Vec2[],
  },
  eBlock: { x: 64, z: 47.5, w: 48, d: 12, levels: 5 },
  hostels: {
    'BH-3': { x: 50.5, z: -108, w: 11, d: 20 },
    'BH-4': { x: 50.5, z: -83, w: 11, d: 20 },
    'BH-5': { x: 122, z: 112, w: 22, d: 14 },
    'BH-6': { x: 122, z: 140, w: 22, d: 14 },
    'BH-8': { x: 92, z: 112, w: 19, d: 14 },
    'BH-9': { x: 93.5, z: 140, w: 17, d: 14 },
    'BH-10': { x: 118, z: 201, w: 30, d: 13 },
  },
  // Beside the basketball court. Lock the real positions with ?edit=1.
  ladiesHostels: {
    'LH-1': { x: 16, z: 89, w: 20, d: 11 },
    'LH-2': { x: 23.5, z: 108, w: 22, d: 12 },
  },
  cricket: { x: 127, z: 75, w: 26, d: 42 },
  backGate: { x: 155, z: 48.8, yaw: -1.79, opening: 7, pillar: 1, height: 5.2 },
  scooterBay: { x: 151.3, z: 39.5, w: 7, d: 4, yaw: 0, h: 1.1 },
  cafeteria: {
    arcade: 3.5, // how far the ground floor is set back behind the columns
    pier: 1.4, // solid end walls either side of the arcade
    stalls: [{ name: 'AMUL PARLOUR', side: -8 }, { name: 'MAGGI CENTER', side: 8 }],
    counter: { w: 8, d: 0.9, h: 1.1 },
    // Local to the front wall: [metres along it, metres out from it].
    plaza: [[-16, 0], [-16, 2.2], [0, 3.6], [8, 8.8], [11.8, 11], [14.5, 0]] as Vec2[],
    tables: [[3.2, 2.6], [7.2, 2.6], [11.2, 2.6], [7.2, 6], [11.2, 6]] as Vec2[],
    lamps: [[-10, 1.9], [5, 5.6]] as Vec2[],
  },
  garden: {
    label: 'OYO GARDEN',
    // Stepped terraces: each rect is walkable, 0.4 m per step.
    terraces: [
      { x: 40, z: 70, w: 13, d: 8, h: 0.4 },
      { x: 40, z: 70, w: 10, d: 5.8, h: 0.8 },
      { x: 40, z: 70, w: 7, d: 3.6, h: 1.2 },
    ],
    // Stone seating slabs with a shade tree in the middle.
    platforms: [[51, 74], [57, 79], [65, 74.5], [70, 81], [75, 78]] as Vec2[],
    platformSize: 4.2,
    walkway: [[24, 61], [31, 72], [34, 77.5], [45, 78], [52, 79], [58, 83.5], [64, 80], [72, 85], [79, 82], [89, 84.5]] as Vec2[],
    benches: [[31, 67], [49, 70], [43, 80.5], [60.5, 81], [66, 85], [81, 84.6]] as Vec2[],
    lamps: [[30, 69], [48, 77], [54.5, 83], [61, 73], [66.5, 79], [73, 82.6], [80.5, 80.5]] as Vec2[],
    noticeboard: { x: 86, z: 81.6 },
    statue: { x: 48, z: 67.4, w: 2.4, d: 1.6, h: 4 },
    pylon: { x: 78, z: 85.2, w: 0.5, d: 1.7, h: 4.6 },
  },
};

const KINDS = ['academic', 'library', 'cafeteria', 'hostel', 'ladies'];
const STYLES = ['beige', 'white', 'mauve', 'mustard', 'coolGrey', 'stone', 'maroon', 'cream', 'panel', 'rose'];
/** `levels` is what the photos show; OSM's building:levels is wrong for several blocks. `front` is the polygon edge with the entrance. */
const OSM_BUILDINGS: Record<string, { label: string; kind: string; style: string; levels: number; front?: number }> = {
  'A-Block': { label: 'A-BLOCK', kind: 'academic', style: 'white', levels: 4 },
  'ITER Administrative Block': { label: 'ADMIN BLOCK', kind: 'academic', style: 'white', levels: 3, front: 6 },
  'C-block': { label: 'C-BLOCK', kind: 'academic', style: 'cream', levels: 4, front: 23 },
  'D-block': { label: 'D-BLOCK', kind: 'academic', style: 'coolGrey', levels: 4 },
  'Central Library': { label: 'CENTRAL LIBRARY', kind: 'library', style: 'stone', levels: 5, front: 12 },
  'Bansuri Guru Auditorium': { label: 'BANSURI GURU AUDITORIUM', kind: 'academic', style: 'maroon', levels: 4, front: 8 },
  'S-Block (Sports Complex)': { label: 'S-BLOCK', kind: 'academic', style: 'cream', levels: 6, front: 3 },
  'F-Block': { label: 'F-BLOCK', kind: 'academic', style: 'beige', levels: 5 },
  'G-Block': { label: 'G-BLOCK', kind: 'academic', style: 'beige', levels: 4 },
  'Centre for Data Science': { label: 'DATA SCIENCE', kind: 'academic', style: 'white', levels: 2, front: 1 },
  'ITER Cafeteria': { label: 'CAFETERIA', kind: 'cafeteria', style: 'panel', levels: 5 },
  'ITER Boys Hostel 1': { label: 'BH-1', kind: 'hostel', style: 'beige', levels: 4 },
  'ITER Boys Hostel 2': { label: 'BH-2', kind: 'hostel', style: 'mustard', levels: 4 },
  'ITER Boys Hostel 7': { label: 'BH-7', kind: 'hostel', style: 'white', levels: 6 },
};
const OSM_AREAS: Record<string, { label: string; kind: string }> = {
  'E-Block Lawn': { label: PROCEDURAL.garden.label, kind: 'garden' },
  'ITER Basketball Court': { label: 'BASKETBALL COURT', kind: 'basketball' },
  Futsal: { label: 'FUTSAL', kind: 'futsal' },
};
/** Edges of each fenced area that have a 3 m way in. */
const FENCE_GAPS: Record<string, number[]> = { futsal: [1, 3], basketball: [1, 5], cricket: [0, 3] };

const ORIGIN = { lat: 20.24866, lng: 85.8004 };
const LAT: Vec2 = [20.2452, 20.2508];
const LNG: Vec2 = [85.7996, 85.8029];
const SCALE = 0.6;
const LEVEL_HEIGHT = 3.6;
const PLAYER_RADIUS = 0.45;
const DATA = new URL('../packages/shared/data/', import.meta.url);
const OVERRIDES = process.argv[2] ? pathToFileURL(process.argv[2]) : new URL('campus-overrides.geojson', DATA);
const OUT = process.argv[3] ? pathToFileURL(process.argv[3]) : new URL('../packages/shared/src/campusLayout.ts', import.meta.url);

/* ---------- geometry ---------- */
const r2 = (n: number) => Math.round(n * 100) / 100 || 0;
const project = ([lng, lat]: Vec2): Vec2 => [
  r2((lng - ORIGIN.lng) * 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180) * SCALE),
  r2(-(lat - ORIGIN.lat) * 110574 * SCALE),
];

/* ---------- overrides: real positions, copied from ?edit=1 ---------- */
interface Feature {
  properties: Record<string, string | undefined>;
  geometry: { type: string; coordinates: unknown };
}
interface Override { name: string; polygon: Vec2[]; levels?: number; kind?: string; style?: string; used?: boolean }
const overrides: Override[] = [];
if (process.argv[2] || existsSync(OVERRIDES))
  for (const f of (JSON.parse(readFileSync(OVERRIDES, 'utf8')) as { features: Feature[] }).features) {
    const { name, kind, style, levels } = f.properties;
    if (!name) throw new Error('Every override needs a "name" property');
    const fail = (why: string): never => { throw new Error(`Override ${name}: ${why}`); };
    if (f.geometry.type !== 'Polygon') fail('geometry must be a Polygon');
    if (overrides.some((o) => o.name === name)) fail('listed twice');
    if (kind !== undefined && !KINDS.includes(kind)) fail(`kind must be one of ${KINDS.join(', ')}`);
    if (style !== undefined && !STYLES.includes(style)) fail(`style must be one of ${STYLES.join(', ')}`);
    const floors = levels === undefined ? undefined : Number(levels);
    if (floors !== undefined && !(Number.isInteger(floors) && floors >= 1 && floors <= 20)) fail('levels must be a whole number from 1 to 20');
    let polygon = (f.geometry.coordinates as Vec2[][])[0]!.map(project);
    const first = polygon[0], last = polygon.at(-1);
    if (first && last && first[0] === last[0] && first[1] === last[1]) polygon = polygon.slice(0, -1);
    if (polygon.length < 3) fail('needs at least three corners');
    if (!polygon.every((p) => Math.hypot(...p) <= 500)) fail('is over 500 m from campus; coordinates must be [longitude, latitude]');
    overrides.push({ name, polygon, ...(kind && { kind }), ...(style && { style }), ...(floors && { levels: floors }) });
  }
const overrideFor = (...names: string[]) => {
  const o = overrides.find((q) => names.includes(q.name));
  if (o) o.used = true;
  return o;
};

const west = project([LNG[0], LAT[0]]), east = project([LNG[1], LAT[1]]);
// Grow the walkable area when an override lies outside it, leaving room to walk round the building.
const reach = overrides.flatMap((o) => o.polygon), ROOM = 12;
const minX = r2(Math.min(west[0], ...reach.map((p) => p[0] - ROOM))), maxZ = r2(Math.max(west[1], ...reach.map((p) => p[1] + ROOM)));
const maxX = r2(Math.max(east[0], ...reach.map((p) => p[0] + ROOM))), minZ = r2(Math.min(east[1], ...reach.map((p) => p[1] - ROOM)));
const BOUNDS: Box = [minX, minZ, maxX, maxZ];
const inBounds = ([x, z]: Vec2, pad = 0) => x >= minX + pad && x <= maxX - pad && z >= minZ + pad && z <= maxZ - pad;
const pairs = <T>(a: T[]) => a.slice(1).map((b, i) => [a[i]!, b] as const);
const ring = (p: Vec2[]) => p.map((a, i) => [a, p[(i + 1) % p.length]!] as const);

function inside([x, z]: Vec2, poly: Vec2[]) {
  let hit = false;
  for (const [[ax, az], [bx, bz]] of ring(poly))
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  return hit;
}
function segDist([x, z]: Vec2, [ax, az]: Vec2, [bx, bz]: Vec2) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}
const lineDist = (p: Vec2, line: Vec2[]) => Math.min(...pairs(line).map(([a, b]) => segDist(p, a, b)));
const polyDist = (p: Vec2, poly: Vec2[]) => (inside(p, poly) ? 0 : Math.min(...ring(poly).map(([a, b]) => segDist(p, a, b))));
function simplify(line: Vec2[], eps: number): Vec2[] {
  if (line.length < 3) return line;
  const a = line[0]!, b = line.at(-1)!;
  let worst = 0, at = 0;
  line.forEach((p, i) => {
    const d = segDist(p, a, b);
    if (d > worst) [worst, at] = [d, i];
  });
  return worst <= eps ? [a, b] : [...simplify(line.slice(0, at + 1), eps).slice(0, -1), ...simplify(line.slice(at), eps)];
}
/** Points every `step` metres with the unit direction of travel. */
function walk(line: Vec2[], step: number, start = 0) {
  const out: { p: Vec2; d: Vec2 }[] = [];
  let next = start, done = 0;
  for (const [a, b] of pairs(line)) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d: Vec2 = [(b[0] - a[0]) / (len || 1), (b[1] - a[1]) / (len || 1)];
    for (; next <= done + len; next += step) out.push({ p: [a[0] + d[0] * (next - done), a[1] + d[1] * (next - done)], d });
    done += len;
  }
  return out;
}
const boundsOf = (p: Vec2[]): Box => [
  Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])),
  Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1])),
];
/** A wall seen from outside: its middle, the way it faces, and its length. */
interface Frame { x: number; z: number; yaw: number; len: number }
/** Point `side` metres along a wall and `out` metres in front of it. */
const at = (f: { x: number; z: number; yaw?: number }, side: number, out: number): Vec2 => {
  const s = Math.sin(f.yaw ?? 0), c = Math.cos(f.yaw ?? 0);
  return [r2(f.x + c * side + s * out), r2(f.z - s * side + c * out)];
};
const rectPoly = (r: Rect): Vec2[] => [at(r, -r.w / 2, -r.d / 2), at(r, r.w / 2, -r.d / 2), at(r, r.w / 2, r.d / 2), at(r, -r.w / 2, r.d / 2)];
const rectBox = (r: Rect): Box => boundsOf(rectPoly(r));
function frameOf(poly: Vec2[], edge?: number): Frame {
  const frames = ring(poly).map(([a, c]) => {
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]), x = (a[0] + c[0]) / 2, z = (a[1] + c[1]) / 2;
    let n: Vec2 = [(c[1] - a[1]) / len, -(c[0] - a[0]) / len];
    if (inside([x + n[0] * 0.1, z + n[1] * 0.1], poly)) n = [-n[0], -n[1]];
    return { x: r2(x), z: r2(z), yaw: Math.round(Math.atan2(n[0], n[1]) * 1e4) / 1e4, len: r2(len) };
  });
  return (edge !== undefined && frames[edge]) || frames.reduce((a, b) => (b.len > a.len ? b : a));
}

/** Cover a footprint with axis-aligned boxes, largest first. Boxes under `min` cells are dropped. */
function decompose(poly: Vec2[], C = 0.5, min = 3, skip?: Vec2[]): Box[] {
  const [x0, z0, x1, z1] = boundsOf(poly);
  const solid = (p: Vec2) => inside(p, poly) && !(skip && inside(p, skip));
  const w = Math.ceil((x1 - x0) / C), h = Math.ceil((z1 - z0) / C);
  const cell = Array.from({ length: h }, (_, j) =>
    Array.from({ length: w }, (_, i) => solid([x0 + (i + 0.5) * C, z0 + (j + 0.5) * C])));
  const out: Box[] = [];
  for (;;) {
    let best = { area: 0, i: 0, j: 0, w: 0, h: 0 };
    const heights = new Array<number>(w).fill(0);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) heights[i] = cell[j]![i] ? heights[i]! + 1 : 0;
      for (let i = 0; i < w; i++) {
        let low = Infinity;
        for (let k = i; k < w && heights[k]! > 0; k++) {
          low = Math.min(low, heights[k]!);
          const area = low * (k - i + 1);
          if (area > best.area) best = { area, i, j: j - low + 1, w: k - i + 1, h: low };
        }
      }
    }
    if (!best.area) return out;
    for (let j = best.j; j < best.j + best.h; j++) cell[j]!.fill(false, best.i, best.i + best.w);
    // Slivers of a rotated wall are under the player's radius anyway.
    if (best.area >= min) out.push([x0 + best.i * C, z0 + best.j * C, x0 + (best.i + best.w) * C, z0 + (best.j + best.h) * C].map(r2) as Box);
  }
}
/** Colliders for something small or turned: finer cells, nothing dropped. */
const solids = (r: Slab): Solid[] => (r.yaw ? decompose(rectPoly(r), 0.25, 1) : [rectBox(r)]).map((b) => [...b, r.h]);

/* ---------- read OSM ---------- */
const { features } = JSON.parse(
  readFileSync(new URL('iter-campus.geojson', DATA), 'utf8'),
) as { features: Feature[] };

interface Sign { x: number; z: number; yaw: number; width: number }
interface Building {
  id: string; name: string; label: string; kind: string; style: string; source: 'osm' | 'procedural';
  levels: number; height: number; polygon: Vec2[]; bounds: Box; boxes: Box[]; sign: Sign; front?: number; overridden?: true;
}
interface Road { id: string; kind: 'road' | 'path'; width: number; points: Vec2[] }
const buildings: Building[] = [];
const areas: { id: string; name: string; label: string; kind: string; polygon: Vec2[]; bounds: Box }[] = [];
const roads: Road[] = [];
const NO_SIGN: Sign = { x: 0, z: 0, yaw: 0, width: 0 };

const addBuilding = (b: Omit<Building, 'height' | 'bounds' | 'boxes' | 'sign'>) =>
  buildings.push({ ...b, height: r2(b.levels * LEVEL_HEIGHT), bounds: boundsOf(b.polygon), boxes: decompose(b.polygon), sign: NO_SIGN });

/** The parts of a building an override replaces. */
const replace = (o?: Override) => o && {
  polygon: o.polygon, overridden: true as const, ...(o.levels && { levels: o.levels }), ...(o.kind && { kind: o.kind }), ...(o.style && { style: o.style }),
};

for (const f of features) {
  const t = f.properties, id = t['@id'] ?? '', name = t.name ?? '';
  if (f.geometry.type !== 'Polygon') continue;
  const raw = (f.geometry.coordinates as Vec2[][])[0]!.map(project);
  if (!raw.every((p) => inBounds(p))) continue;
  const polygon = simplify(raw, 0.2).slice(0, -1);
  const b = OSM_BUILDINGS[name], a = OSM_AREAS[name];
  if (b) addBuilding({ id, name, ...b, source: 'osm', polygon, ...replace(overrideFor(name, b.label)) });
  if (a) areas.push({ id, name, ...a, polygon, bounds: boundsOf(polygon) });
}
for (const n of [...Object.keys(OSM_BUILDINGS), ...Object.keys(OSM_AREAS)])
  if (![...buildings, ...areas].some((b) => b.name === n)) throw new Error(`OSM polygon missing: ${n}`);

for (const f of features) {
  const t = f.properties, hw = t.highway;
  if (f.geometry.type !== 'LineString' || !hw) continue;
  // The public streets we keep: the approach to the main gate, and the Cafeteria road out to the Back Gate.
  const approach = ['way/703807030', 'way/1366786148', 'way/1366786149', 'way/1366786150'].includes(t['@id']!);
  if (!approach && t.access !== 'private' && hw !== 'service' && hw !== 'path') continue;
  const kind = hw === 'path' ? 'path' : 'road';
  const underground = Number(t.layer) < 0;
  // Split into runs inside the bounds (and outside buildings for underpasses).
  let run: Vec2[] = [], part = 0;
  const flush = () => {
    if (run.length > 1) roads.push({ id: `${t['@id']}${part++ ? `#${part}` : ''}`, kind, width: kind === 'path' ? 2 : t.oneway === 'yes' ? 3.8 : 4.6, points: simplify(run, 0.1) });
    run = [];
  };
  let line = (f.geometry.coordinates as Vec2[]).map(project);
  // This loop's last leg hugs the Cafeteria wall: it is the seating plaza, so join the Back Gate road instead.
  if (t['@id'] === 'way/1523416730') line = [...line.slice(0, 3), [145.5, 46.65]];
  for (const p of underground ? walk(line, 0.5).map((s) => s.p.map(r2) as Vec2) : line)
    if (inBounds(p) && !(underground && buildings.some((b) => polyDist(p, b.polygon) < 0.5))) run.push(p);
    else flush();
  flush();
}

/* ---------- hand-placed landmarks ---------- */
const { gate, garden, backGate, scooterBay, cafeteria } = PROCEDURAL;
/** First thing a footprint runs into, if any. */
function collision(polygon: Vec2[], self = '') {
  const [x0, z0, x1, z1] = boundsOf(polygon);
  for (let x = x0; x <= x1; x += 0.5) for (let z = z0; z <= z1; z += 0.5) {
    const p: Vec2 = [x, z];
    if (!inside(p, polygon)) continue;
    const building = buildings.find((b) => b.id !== self && polyDist(p, b.polygon) < 2);
    const other = areas.find((a) => a.id !== self && polyDist(p, a.polygon) < 0.5) ?? roads.find((q) => lineDist(p, q.points) < q.width / 2 + 0.6);
    if (building || other) return { with: building?.label ?? other!.id, moved: building?.overridden, at: `${r2(x)}, ${r2(z)}` };
  }
  return undefined;
}
/** Your surveyed positions win: overlaps with them are reported, guesses must still fit. */
function checkOverlap(label: string, polygon: Vec2[], overridden?: boolean, self?: string) {
  const hit = collision(polygon, self);
  if (!hit) return;
  const message = `${label} overlaps ${hit.with} at ${hit.at}`;
  if (!overridden && !hit.moved) throw new Error(message);
  console.warn(`Warning: ${message}`);
}
const cricket = rectPoly(PROCEDURAL.cricket);
checkOverlap('CRICKET GROUND', cricket);
areas.push({ id: 'procedural/cricket', name: 'Cricket Ground', label: 'CRICKET GROUND', kind: 'cricket', polygon: cricket, bounds: boundsOf(cricket) });
for (const b of buildings) if (b.overridden) checkOverlap(b.label, b.polygon, true, b.id);
const real = [...buildings];

function place(label: string, kind: string, style: string, levels: number, footprint: Vec2[], o = overrideFor(label)) {
  const b = { kind, style, levels, polygon: footprint, ...replace(o) };
  if (!b.polygon.every((p) => inBounds(p, 2))) throw new Error(`${label} is out of bounds`);
  checkOverlap(label, b.polygon, !!o);
  addBuilding({ id: `procedural/${label}`, name: label, label, source: 'procedural', ...(label === 'E-BLOCK' && { front: 0 }), ...b });
}
place('E-BLOCK', 'academic', 'coolGrey', PROCEDURAL.eBlock.levels, rectPoly(PROCEDURAL.eBlock));
const hostelStyles = ['beige', 'mustard', 'white', 'mauve'];
Object.entries(PROCEDURAL.hostels).forEach(([label, r], i) => place(label, 'hostel', hostelStyles[i % 4]!, 4, rectPoly(r)));
for (const [label, r] of Object.entries(PROCEDURAL.ladiesHostels)) place(label, 'ladies', 'rose', 4, rectPoly(r));
for (const o of overrides.filter((q) => !q.used)) {
  if (!o.kind) throw new Error(`Override ${o.name} matches no building; add a "kind" to create it`);
  place(o.name, o.kind, o.kind === 'ladies' ? 'rose' : 'beige', 4, o.polygon, o);
}

const lawn = areas.find((a) => a.kind === 'garden')!;
const platformRects = garden.platforms.map(([x, z]) => ({ x, z, w: garden.platformSize, d: garden.platformSize, h: 0.45 }));
for (const r of [...garden.terraces, ...platformRects, garden.statue, garden.pylon])
  if (!rectPoly(r).every((p) => inside(p, lawn.polygon))) throw new Error(`Garden slab at ${r.x}, ${r.z} leaves the lawn`);

/* ---------- walk-up details, placed from each building's own wall ---------- */
const building = (label: string) => buildings.find((b) => b.label === label)!;
const cafe = building('CAFETERIA'), cafeFront = frameOf(cafe.polygon);
const turned = (f: Frame, side: number, out: number, w: number, d: number, h: number): Slab => {
  const [x, z] = at(f, side, out);
  return { x, z, w, d, h, yaw: f.yaw };
};
const arcade = turned(cafeFront, 0, 0.5 - cafeteria.arcade / 2, cafeFront.len - cafeteria.pier * 2, cafeteria.arcade + 1, LEVEL_HEIGHT);
cafe.boxes = decompose(cafe.polygon, 0.25, 3, rectPoly(arcade));
const counters = cafeteria.stalls.map((s) => ({
  name: s.name, ...turned(cafeFront, s.side, cafeteria.counter.d / 2 + 0.15 - cafeteria.arcade, cafeteria.counter.w, cafeteria.counter.d, cafeteria.counter.h),
}));
const columns = [-12.9, -3.3, 3.3, 12.9].map((s) => turned(cafeFront, s, -0.35, 0.5, 0.5, LEVEL_HEIGHT));
const tables = cafeteria.tables.map(([s, o]) => turned(cafeFront, s, o, 1.7, 1.7, 0.8));
const plaza = cafeteria.plaza.map(([s, o]) => at(cafeFront, s, o));

/** Three wide steps up to a landing against a wall. */
const stairs = (f: Frame, side: number, w: number, run: number, kind: string) =>
  [3, 2, 1].map((n, i) => ({ kind, ...turned(f, side, (n * run) / 2, w, n * run, r2(0.4 * (i + 1))) }));
const library = building('CENTRAL LIBRARY'), eBlock = building('E-BLOCK');
const steps = [
  ...stairs(frameOf(library.polygon, library.front), 3, 9, 0.6, 'library'),
  ...stairs(frameOf(eBlock.polygon, eBlock.front), 13.5, 18, 0.7, 'gallery'),
];

/** Free-standing portico columns: [along the wall, out from it, height]. */
const portico = (label: string, edge: number, size: number, spots: [number, number, number][]) => {
  const b = building(label);
  return spots.map(([s, o, h]) => turned(frameOf(b.polygon, edge), s, o, size, size, h));
};
const pillars = [
  ...portico('ADMIN BLOCK', 6, 0.5, [[-2.8, 2.3, 5.6], [2.8, 2.3, 5.6]]),
  ...portico('C-BLOCK', 23, 0.6, [[-8.8, 3.9, 9], [-3.4, 3.9, 9], [3.4, 3.9, 9], [8.8, 3.9, 9]]),
  ...portico('DATA SCIENCE', 3, 0.5, [[-2, 3, 3.4], [2, 3, 3.4]]),
];

const fences = areas.filter((a) => FENCE_GAPS[a.kind]).map((a) => ({
  kind: a.kind,
  runs: ring(a.polygon).flatMap(([p, q], i): [Vec2, Vec2][] => {
    if (!FENCE_GAPS[a.kind]!.includes(i)) return [[p, q]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const cut = (t: number): Vec2 => [r2(p[0] + (q[0] - p[0]) * t), r2(p[1] + (q[1] - p[1]) * t)];
    return [[p, cut(0.5 - 1.5 / len)], [cut(0.5 + 1.5 / len), q]];
  }),
}));
const fenceSlab = ([a, b]: [Vec2, Vec2]): Slab => ({
  x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, w: Math.hypot(b[0] - a[0], b[1] - a[1]), d: 0.4, h: 2.2, yaw: -Math.atan2(b[1] - a[1], b[0] - a[0]),
});
const scooters = Array.from({ length: 7 }, (_, i): [number, number, number, number] => [...at(scooterBay, (i - 3) * 0.9, 0.2), r2(scooterBay.yaw + Math.PI), 1]);

/* ---------- colliders ---------- */
const half = gate.opening / 2;
const gateBoxes: Solid[] = [
  [gate.x - half - gate.pillar, gate.z - gate.depth / 2, gate.x - half, gate.z + gate.depth / 2, gate.height],
  [gate.x + half, gate.z - gate.depth / 2, gate.x + half + gate.pillar, gate.z + gate.depth / 2, gate.height],
  [gate.tower.x - gate.tower.base / 2, gate.tower.z - gate.tower.base / 2, gate.tower.x + gate.tower.base / 2, gate.tower.z + gate.tower.base / 2, gate.tower.height],
  ...gate.booths.map(([x, z]): Solid => [x - 1.1, z - 1.1, x + 1.1, z + 1.1, 2.8]),
  ...gate.barricades.map(([x, z]): Solid => [x - 1.1, z - 0.3, x + 1.1, z + 0.3, 1.4]),
];
const nb = garden.noticeboard;
const colliders: Solid[] = [
  ...buildings.flatMap((b) => b.boxes.map((q): Solid => [...q, b.height])),
  ...gateBoxes,
  ...[...garden.terraces, ...platformRects].map((r): Solid => [...rectBox(r), r.h]),
  [nb.x - 1.5, nb.z - 0.3, nb.x + 1.5, nb.z + 0.3, 2.6],
  ...[garden.statue, garden.pylon, ...counters, ...columns, ...tables, ...steps, ...pillars].flatMap(solids),
  ...fences.flatMap((f) => f.runs.map(fenceSlab)).flatMap(solids),
  ...solids({ ...scooterBay, w: 6.6, d: 1.7 }),
  ...solids({ ...backGate, w: backGate.opening + backGate.pillar * 2, d: 0.8, h: backGate.height }),
].map((c) => c.map(r2) as Solid);

const tall = colliders.filter((c) => c[4] > 0.5);
const boxDist = ([x, z]: Vec2, [x0, z0, x1, z1]: Box | Solid) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
const clear = (p: Vec2, r: number) => inBounds(p, r + 0.5) && tall.every((c) => boxDist(p, c) >= r);

/* ---------- reachability from the gate ---------- */
const key = (i: number, j: number) => `${i},${j}`;
const gateSpawn: Vec2 = [gate.x, gate.z - 17];
const reached = new Set<string>();
const queue: Vec2[] = [gateSpawn.map(Math.round) as Vec2];
while (queue.length) {
  const [i, j] = queue.pop()!;
  if (reached.has(key(i, j)) || !clear([i, j], PLAYER_RADIUS + 0.1)) continue;
  reached.add(key(i, j));
  queue.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
}
const open = (p: Vec2, r = 1) => clear(p, r) && reached.has(key(Math.round(p[0]), Math.round(p[1])));

/* ---------- facade signs and zones ---------- */
// yaw is the way the facade faces; arriving players look the opposite way, at the landmark.
interface Zone { id: string; label: string; x: number; z: number; yaw: number; markerHeight: number; travel: boolean }
const zones: Zone[] = [];
const roadDist = (p: Vec2) => Math.min(...roads.map((r) => lineDist(p, r.points) - r.width / 2));
for (const b of buildings) {
  let best: { score: number; sign: Sign; spawn: Vec2 } | undefined;
  const front = b === cafe ? cafeFront : b.front !== undefined && b.polygon[b.front] ? frameOf(b.polygon, b.front) : undefined;
  for (const f of b.polygon.map((_, i) => frameOf(b.polygon, i))) {
    if (f.len < 4) continue;
    const spawn = [2.5, 3.5, 5, 6.5].map((d) => at(f, 0, d)).find((p) => open(p));
    if (!spawn) continue;
    const isFront = front && f.x === front.x && f.z === front.z;
    const score = Math.min(f.len, 24) - Math.max(0, roadDist(spawn)) * 2 + (isFront ? 1000 : 0);
    if (!best || score > best.score) best = { score, spawn, sign: { x: f.x, z: f.z, yaw: r2(f.yaw), width: f.len } };
  }
  if (front && best && best.score < 500) console.warn(`Warning: the front of ${b.label} is not reachable; using another side`);
  if (!best) throw new Error(`${b.label} has no reachable facade`);
  b.sign = best.sign;
  zones.push({
    id: b.label.toLowerCase().replace(/[^a-z0-9]+/g, '-'), label: b.label, x: best.spawn[0], z: best.spawn[1], yaw: best.sign.yaw,
    markerHeight: r2(b.height + 3.5), travel: b.kind === 'hostel' || b.kind === 'ladies' || ['CAFETERIA', 'E-BLOCK', 'C-BLOCK', 'G-BLOCK', 'F-BLOCK'].includes(b.label),
  });
}
const gardenSpawn: Vec2 = [nb.x - 2, r2(nb.z + 2.6)];
if (!open(gardenSpawn) || !open(gateSpawn) || !open([nb.x, nb.z + 2])) throw new Error('Gate or garden spawn is blocked');
zones.unshift(
  { id: 'main-gate', label: 'MAIN GATE', x: gateSpawn[0], z: gateSpawn[1], yaw: 3.14, markerHeight: 12, travel: true },
  { id: 'oyo-garden', label: garden.label, x: gardenSpawn[0], z: gardenSpawn[1], yaw: 1.57, markerHeight: 7, travel: true },
);
const hostelNo = (z: Zone) => (/^[bl]h-\d+$/.test(z.id) ? Number(z.id.slice(3)) + (z.id[0] === 'l' ? 100 : 0) : 0);
zones.sort((a, b) => hostelNo(a) - hostelNo(b));

/* ---------- relic spawns: 2-4 spots around every fast-travel zone ---------- */
const relicSpawns: Vec2[] = [];
for (const z of zones.filter((q) => q.travel)) {
  const want = z.id === 'main-gate' || z.id === 'oyo-garden' ? 4 : 2;
  let got = 0;
  for (let k = 0; k < 60 && got < want; k++) {
    const ang = k * 2.39996, dist = 3 + k * 0.22;
    const p: Vec2 = [r2(z.x + Math.cos(ang) * dist), r2(z.z + Math.sin(ang) * dist)];
    if (open(p, 1.2) && colliders.every((c) => boxDist(p, c) > 0.6) && relicSpawns.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 5)) got += relicSpawns.push(p) ? 1 : 0;
  }
  if (got < want) throw new Error(`Not enough relic spots at ${z.id}`);
}

/* ---------- props ---------- */
type Prop = [x: number, z: number, yaw: number, scale: number];
const noise = (i: number) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const props = { trees: [] as Prop[], lamps: [] as Prop[], benches: [] as Prop[], bollards: [] as Prop[], rings: [] as Prop[], palms: [] as Prop[], scooters: scooters as Prop[], buses: [] as Prop[] };
const keepOut = [plaza, rectPoly({ ...scooterBay, w: 9, d: 6 }), ...[...steps, ...pillars].map(rectPoly)];
// Palms along the cricket fence and in the garden, as in the reference frames.
for (let i = 0; i < 8; i++) if (i !== 3 && i !== 4) props.palms.push([115.5 + i * 3.3, 52.6, r2(noise(i) * 6.28), r2(0.85 + noise(i + 3) * 0.3)]);
for (const [x, z] of [[37, 64], [54, 77], [61.5, 78], [69, 73.5], [76, 82], [39, 80], [83, 84.8]] as Vec2[]) props.palms.push([x, z, r2(noise(x) * 6.28), r2(0.8 + noise(z) * 0.3)]);

/* ---------- parked vehicles: solid, and never on a road, a doorway or a relic ---------- */
function park(f: Pick<Frame, 'x' | 'z' | 'yaw'>, side: number, out: number, w: number, d: number, h: number): Slab | undefined {
  const [x, z] = at(f, side, out), s: Slab = { x, z, w, d, h, yaw: f.yaw };
  for (let i = -w / 2 - 0.6; i <= w / 2 + 0.6; i += 0.4) for (let j = -d / 2 - 0.3; j <= d / 2 + 0.3; j += 0.3) {
    const p = at({ ...f, x, z }, i, j);
    if (!clear(p, 0.2) || roadDist(p) < 0.15 || [plaza, ...areas.map((a) => a.polygon)].some((q) => polyDist(p, q) < 0.4)) return undefined;
    if (zones.some((q) => Math.hypot(q.x - p[0], q.z - p[1]) < 1.6) || [...relicSpawns, ...props.palms].some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1)) return undefined;
  }
  const boxes = solids(s).map((c) => c.map(r2) as Solid);
  colliders.push(...boxes);
  tall.push(...boxes);
  keepOut.push(rectPoly(s));
  return s;
}
/** College buses on the verge of the Cafeteria road. */
for (const r of roads.filter((q) => /1366786(148|149|150)$/.test(q.id))) for (let i = 1; i < r.points.length; i++) {
  const [ax, az] = r.points[i - 1]!, [bx, bz] = r.points[i]!, len = Math.hypot(bx - ax, bz - az), yaw = -Math.atan2(bz - az, bx - ax);
  for (let t = 0; t <= len && props.buses.length < 2; t += 0.5) for (const s of [1, -1]) {
    if (props.buses.length === 2) break;
    const spot = park({ x: ax + ((bx - ax) * t) / len, z: az + ((bz - az) * t) / len, yaw }, 0, s * (r.width / 2 + 1.65), 8, 2.3, 3);
    if (spot) props.buses.push([r2(spot.x), r2(spot.z), r2(yaw), 1]);
  }
}
if (props.buses.length < 2) console.warn('Warning: no room for both buses on the Cafeteria road');
/** Four two-wheelers by each hostel, beside the entrance if they fit. */
for (const b of buildings.filter((q) => q.kind === 'hostel' || q.kind === 'ladies')) {
  const door = { x: b.sign!.x, z: b.sign!.z, yaw: b.sign!.yaw }, walls = [door, ...b.polygon.map((_, i) => frameOf(b.polygon, i)).filter((f) => f.len > 6)];
  const spot = walls.flatMap((f) => [5, -5, 6.5, -6.5, 3.6, -3.6, 9, -9, 12, -12].map((s) => () => park(f, s, 2.4, 3.5, 1.7, 1.1))).reduce<Slab | undefined>((found, attempt) => found ?? attempt(), undefined);
  if (!spot) { console.warn(`Warning: no room to park two-wheelers at ${b.label}`); continue; }
  for (let i = 0; i < 4; i++) props.scooters.push([...at(spot, (i - 1.5) * 0.88, 0), r2(spot.yaw! + (noise(props.scooters.length) - 0.5) * 0.25), 1]);
}
const freeSpot = (p: Vec2, pad: number, list: Prop[], gap: number) =>
  inBounds(p, 1.5) && !(Math.abs(p[0] - gate.x) < 13 && p[1] < gate.z + 3 && p[1] > gate.z - 34) && // keep the gate in plain view
  buildings.every((b) => polyDist(p, b.polygon) > pad) && gateBoxes.every((c) => boxDist(p, c) > pad) &&
  areas.every((a) => polyDist(p, a.polygon) > 1) && keepOut.every((k) => polyDist(p, k) > pad) && roadDist(p) > 0.5 && zones.every((q) => Math.hypot(q.x - p[0], q.z - p[1]) > 2.2) &&
  list.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) > gap);
for (const r of roads.filter((q) => q.kind === 'road')) {
  walk(r.points, 9, 4).forEach(({ p, d }, i) => {
    const side = i % 2 ? 1 : -1, off = r.width / 2 + 2.4;
    const t: Vec2 = [r2(p[0] - d[1] * off * side), r2(p[1] + d[0] * off * side)];
    if (freeSpot(t, 2.6, props.trees, 6)) props.trees.push([...t, r2(noise(i) * 6.28), r2(0.8 + noise(i + 50) * 0.5)]);
  });
  walk(r.points, 18, 6).forEach(({ p, d }) => {
    const off = r.width / 2 + 0.9;
    for (const side of [1, -1]) {
      const l: Vec2 = [r2(p[0] - d[1] * off * side), r2(p[1] + d[0] * off * side)];
      if (!freeSpot(l, 0.8, props.lamps, 13)) continue;
      props.lamps.push([...l, r2(Math.atan2(p[0] - l[0], p[1] - l[1])), 1]);
      break;
    }
  });
  walk(r.points, 40, 14).forEach(({ p, d }) => {
    const off = r.width / 2 + 1.6;
    const q: Vec2 = [r2(p[0] - d[1] * off), r2(p[1] + d[0] * off)];
    if (freeSpot(q, 1.5, [...props.lamps, ...props.trees], 2)) props.benches.push([...q, r2(Math.atan2(p[0] - q[0], p[1] - q[1])), 1]);
  });
}
for (let i = 0, x = minX + 6; x < maxX; x += 12) for (let z = minZ + 6; z < maxZ; z += 12, i++) {
  const p: Vec2 = [r2(x + noise(i) * 9), r2(z + noise(i + 999) * 9)];
  if (noise(i + 77) > 0.4 && freeSpot(p, 3.2, props.trees, 6)) props.trees.push([...p, r2(noise(i + 5) * 6.28), r2(0.8 + noise(i + 9) * 0.6)]);
}
for (const [x, z] of garden.platforms) props.trees.push([x, z, 0, 0.62]);
for (const [x, z] of garden.benches) props.benches.push([x, z, 0, 1]);
for (const [x, z] of garden.lamps) props.rings.push([x, z, 0, 1]);
for (const [s, o] of cafeteria.lamps) props.lamps.push([...at(cafeFront, s, o), r2(cafeFront.yaw + Math.PI), 1]);
for (const s of [-1, 1]) for (let k = 0; k < 5; k++) props.bollards.push([r2(gate.x + s * (half + 0.2)), r2(gate.z + 4 + k * 1.6), 0, 1]);
for (const r of roads.filter((q) => q.kind === 'path')) {
  const { p, d } = walk(r.points, 1000, 0.6)[0] ?? {};
  if (p && d) for (const s of [-1, 1]) {
    const q: Vec2 = [r2(p[0] - d[1] * 1.3 * s), r2(p[1] + d[0] * 1.3 * s)];
    if (clear(q, 0.3) && roadDist(q) > 0.1) props.bollards.push([...q, 0, 1]);
  }
}

/* ---------- emit ---------- */
const rows = (a: unknown[]) => `[\n${a.map((v) => `  ${JSON.stringify(v)},`).join('\n')}\n]`;
writeFileSync(OUT, `// GENERATED by \`pnpm map:convert\`. Do not edit: change scripts/convert-map.ts and re-run.
// Map data © OpenStreetMap contributors (ODbL).
// Units: game metres (real metres x ${SCALE}). +x east, +z south, origin at the central roundabout.

export type Vec2 = readonly [x: number, z: number];
export type Box = readonly [minX: number, minZ: number, maxX: number, maxZ: number];
export type Solid = readonly [minX: number, minZ: number, maxX: number, maxZ: number, height: number];
export type Prop = readonly [x: number, z: number, yaw: number, scale: number];
export interface Slab { readonly x: number; readonly z: number; readonly w: number; readonly d: number; readonly h: number; readonly yaw?: number }
export interface Building {
  readonly id: string; readonly name: string; readonly label: string;
  readonly kind: ${KINDS.map((k) => `'${k}'`).join(' | ')};
  readonly style: ${STYLES.map((k) => `'${k}'`).join(' | ')};
  readonly source: 'osm' | 'procedural';
  readonly levels: number; readonly height: number;
  readonly polygon: readonly Vec2[]; readonly bounds: Box; readonly boxes: readonly Box[];
  readonly sign: { readonly x: number; readonly z: number; readonly yaw: number; readonly width: number };
  /** Position comes from campus-overrides.geojson. */
  readonly overridden?: boolean; readonly front?: number;
}
export interface Area {
  readonly id: string; readonly name: string; readonly label: string;
  readonly kind: 'garden' | 'basketball' | 'futsal' | 'cricket'; readonly polygon: readonly Vec2[]; readonly bounds: Box;
}
export interface Road { readonly id: string; readonly kind: 'road' | 'path'; readonly width: number; readonly points: readonly Vec2[] }
export interface Zone {
  readonly id: string; readonly label: string; readonly x: number; readonly z: number; readonly yaw: number;
  readonly markerHeight: number; readonly travel: boolean;
}

/* ===== Procedural landmarks (not in OSM). Tune in scripts/convert-map.ts > PROCEDURAL ===== */
export const GATE = ${JSON.stringify(gate, null, 2)} as unknown as {
  readonly x: number; readonly z: number; readonly opening: number; readonly pillar: number; readonly depth: number; readonly height: number;
  readonly sign: string; readonly tower: { readonly x: number; readonly z: number; readonly base: number; readonly height: number };
  readonly booths: readonly Vec2[]; readonly barricades: readonly Vec2[];
};
export const GARDEN: { readonly label: string; readonly terraces: readonly Slab[]; readonly platforms: readonly Slab[]; readonly walkway: readonly Vec2[]; readonly statue: Slab; readonly pylon: Slab } = ${JSON.stringify({ label: garden.label, terraces: garden.terraces, platforms: platformRects, walkway: garden.walkway, statue: garden.statue, pylon: garden.pylon }, null, 2)};
export const NOTICEBOARD = ${JSON.stringify(nb)} as const;
/** The Cafeteria's set-back ground floor. Everything is in world space, turned to match the front wall. */
export const CAFETERIA: {
  readonly front: { readonly x: number; readonly z: number; readonly yaw: number; readonly len: number }; readonly arcade: number; readonly pier: number;
  readonly counters: readonly (Slab & { readonly name: string })[]; readonly columns: readonly Slab[]; readonly tables: readonly Slab[]; readonly plaza: readonly Vec2[];
} = ${JSON.stringify({ front: cafeFront, arcade: cafeteria.arcade, pier: cafeteria.pier, counters, columns, tables, plaza })};
/** Walkable steps, widest and lowest first. */
export const STEPS: readonly (Slab & { readonly kind: string })[] = ${rows(steps)};
export const PILLARS: readonly Slab[] = ${rows(pillars)};
export const FENCES: readonly { readonly kind: string; readonly runs: readonly (readonly [Vec2, Vec2])[] }[] = ${rows(fences)};
export const BACK_GATE = ${JSON.stringify(backGate)} as const;
export const SCOOTER_BAY = ${JSON.stringify(scooterBay)} as const;
export const PROCEDURAL_BUILDINGS: readonly Building[] = ${rows(buildings.filter((b) => b.source === 'procedural'))};

/* ===== From OpenStreetMap ===== */
export const OSM_BUILDINGS: readonly Building[] = ${rows(real.map((b) => b))};
export const BUILDINGS: readonly Building[] = [...OSM_BUILDINGS, ...PROCEDURAL_BUILDINGS];
export const AREAS: readonly Area[] = ${rows(areas)};
export const ROADS: readonly Road[] = ${rows(roads)};

/* ===== Gameplay ===== */
/** Turns game metres back into latitude and longitude, for the layout editor. */
export const PROJECTION = ${JSON.stringify({ ...ORIGIN, scale: SCALE })} as const;
/** Upper floors with walkable space below: [minX, minZ, maxX, maxZ, underside, top]. */
export const OVERHANGS: readonly (readonly [number, number, number, number, number, number])[] = ${rows(decompose(rectPoly(turned(cafeFront, 0, -cafeteria.arcade / 2, cafeFront.len, cafeteria.arcade, 0))).map((b) => [...b, LEVEL_HEIGHT, cafe.height]))};
export const BOUNDS: Box = ${JSON.stringify(BOUNDS)};
export const COLLIDERS: readonly Solid[] = ${rows(colliders)};
export const ZONES: readonly Zone[] = ${rows(zones)};
export const RELIC_SPAWNS: readonly Vec2[] = ${rows(relicSpawns)};
export const PROPS: { readonly trees: readonly Prop[]; readonly lamps: readonly Prop[]; readonly benches: readonly Prop[]; readonly bollards: readonly Prop[]; readonly rings: readonly Prop[]; readonly palms: readonly Prop[]; readonly scooters: readonly Prop[]; readonly buses: readonly Prop[] } = ${JSON.stringify(props)};
`);
/* ---------- houses outside the wall: scenery without names or colliders ---------- */
const houses = features.filter((f) => f.geometry.type === 'Polygon' && f.properties.building && !(f.properties.name! in OSM_BUILDINGS))
  .map((f) => simplify((f.geometry.coordinates as Vec2[][])[0]!.map(project), 0.3).slice(0, -1))
  .filter((p) => p.length > 2 && !p.some((q) => inBounds(q, -4)))
  .map((polygon, i) => ({ polygon, levels: 1 + Math.floor(noise(i + 40) * 3) }));
writeFileSync(new URL('neighbours.ts', OUT), `// GENERATED by \`pnpm map:convert\`. Do not edit: change scripts/convert-map.ts and re-run.
// Map data © OpenStreetMap contributors (ODbL).
import type { Vec2 } from './campusLayout.ts';

/** Houses outside the campus wall. OSM has no heights for them, so the floors are invented. */
export const NEIGHBOURS: readonly { readonly polygon: readonly Vec2[]; readonly levels: number }[] = ${rows(houses)};
`);
console.table(buildings.map((b) => ({ label: b.label, source: b.source, levels: b.levels, verts: b.polygon.length, boxes: b.boxes.length, zone: zones.find((z) => z.label === b.label)?.id })));
console.log({ roads: roads.length, areas: areas.length, colliders: colliders.length, relics: relicSpawns.length, ...Object.fromEntries(Object.entries(props).map(([k, v]) => [k, v.length])) });
