// Bakes sky light and bounced light for the ground and walls round OYO Garden and the Main Gate. Run it again after moving a building:
//   node scripts/bake-light.mjs            (a few minutes; SAMPLES=16 for a quick look; set BLENDER if Blender is not in /Applications)
// It gathers the shapes from the same code the game uses, then Blender (assets/blender/light.py) writes apps/web/public/light/<place>.webp.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { BUILDINGS, GARDEN, GATE, PROPS, ROADS, lineDistance } from '../packages/shared/src/index.ts';
import { BOUNCE, DAY_SUN, PLACES, RANGE, SIZE } from '../apps/web/src/world/bakedLight.ts';
import { designOf } from '../apps/web/src/world/designs.ts';
import { box, onWall, toShape, wallFrames } from '../apps/web/src/world/geo.ts';
import { piers, planWalls } from '../apps/web/src/world/kitPlan.ts';
import { LAWNS, PAD, PLANTERS, WAYS } from '../apps/web/src/world/lawns.ts';
import { SHAPES } from '../apps/web/src/world/sketch.ts';
import * as THREE from '../apps/web/node_modules/three/build/three.module.js';

const root = resolve(import.meta.dirname, '..'), rgb = (c) => new THREE.Color(c).toArray(), REACH = 60; // metres round a place that still matter
const GRASS = rgb('#5e7d38'), ROAD = rgb('#a9a196'), PAVER = rgb('#a88a78'), SLAB = '#bfb9ac', DEPTH = 0.03; // the lit skin floats this far in front of a wall

const scene = PLACES.map((p) => {
  const shade = [], add = (g, color) => { const flat = g.index ? g.toNonIndexed() : g; shade.push({ color: rgb(color), at: [...flat.getAttribute('position').array].map((n) => +n.toFixed(3)) }); };
  const near = (x, z, r = REACH) => x > p.x0 - r && x < p.x1 + r && z > p.z0 - r && z < p.z1 + r;
  for (const b of BUILDINGS.filter((b) => near((b.bounds[0] + b.bounds[2]) / 2, (b.bounds[1] + b.bounds[3]) / 2))) {
    const d = designOf(b), blocks = piers(b);
    add(new THREE.ExtrudeGeometry(toShape(b.polygon), { depth: b.height + 0.55, bevelEnabled: false }).rotateX(-Math.PI / 2), d.wall);
    for (const t of blocks) add(box(t.w, t.h, t.d, t.x, t.h / 2, t.z, b.sign.yaw), d.tower);
    // Balconies, sunshades and deep roof edges: whatever stands well clear of the wall.
    // shortcut: the extra ledges and canopies in LandmarkDetails.tsx cast no baked shade, as Node cannot load that file; move its build() to a .ts file if that shows.
    for (const { frame, parts } of planWalls(b, blocks.map(({ side, w, d: deep }) => ({ side, w, face: 0.1 + deep / 2 })))) for (const q of parts) for (const [x, y, out, w, h, , deep] of SHAPES[q.part] ?? []) {
      if (h && out < 0.25) continue;
      const g = new THREE.PlaneGeometry(w * q.wide, h ? h * (q.high ?? 1) : deep).rotateX(h ? 0 : -Math.PI / 2).translate(q.side + x * q.wide, q.y + (y + h / 2) * (q.high ?? 1), q.out + out);
      add(onWall(g, frame), q.color ?? d.trim);
    }
  }
  const slabs = [...GARDEN.terraces, ...GARDEN.platforms, GARDEN.statue, GARDEN.pylon, ...PLANTERS.map(([x, z]) => ({ x, z, w: 2.2, h: 0.45, d: 1 }))].filter((s) => near(s.x, s.z, 0));
  for (const s of slabs) add(box(s.w, s.h, s.d, s.x, s.h / 2 - 0.01, s.z), SLAB);
  for (const [x, z] of GATE.booths) if (near(x, z)) add(box(2.2, 2.8, 2.2, x, 1.4, z), '#e3d8c0');

  for (const [x, z, yaw] of [...PROPS.benches, ...LAWNS.benches]) if (near(x, z, 0)) add(box(1.7, 0.08, 0.5, x, 0.45, z, yaw), '#8a6a4a');

  // What gets the light. The ground is cut along every slab, so a slab's top takes the ground's place.
  const lit = { at: [], uv: [], color: [] }, spot = (u, v) => [(u / SIZE), 1 - v / SIZE];
  const quad = (corners, uvs, color) => { for (const i of [0, 1, 2, 0, 2, 3]) { lit.at.push(...corners[i].map((n) => +n.toFixed(3))); lit.uv.push(...uvs[i].map((n) => +n.toFixed(6))); lit.color.push(...color); } };
  const lines = (from, to, edges) => [...new Set([...Array.from({ length: Math.ceil(to - from) }, (_, i) => from + i), to, ...edges.filter((e) => e > from && e < to)])].sort((a, b) => a - b);
  const xs = lines(p.x0, p.x1, slabs.flatMap((s) => [s.x - s.w / 2, s.x + s.w / 2])), zs = lines(p.z0, p.z1, slabs.flatMap((s) => [s.z - s.d / 2, s.z + s.d / 2]));
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const [x0, x1, z0, z1] = [xs[i - 1], xs[i], zs[j - 1], zs[j]], x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    const y = Math.max(0, ...slabs.filter((s) => Math.abs(x - s.x) < s.w / 2 && Math.abs(z - s.z) < s.d / 2).map((s) => s.h));
    const color = y ? rgb(SLAB) : ROADS.some((r) => r.kind === 'road' && lineDistance(x, z, r.points) < r.width / 2) ? ROAD : WAYS.some((r) => lineDistance(x, z, r.points) < r.width / 2) || LAWNS.pads.some((q) => Math.hypot(x - q.x, z - q.z) < PAD) ? PAVER : GRASS;
    const uv = (a, b) => spot(p.u + (a - p.x0) * p.scale, p.v + (b - p.z0) * p.scale);
    quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [uv(x0, z1), uv(x1, z1), uv(x1, z0), uv(x0, z0)], color);
  }
  for (const w of p.walls) {
    const frames = wallFrames(w.b), n = frames.findIndex((f) => f.x === w.f.x && f.z === w.f.z), blocks = piers(w.b), d = designOf(w.b), half = w.f.len / 2;
    const front = planWalls(w.b, []).findIndex((q) => q.front) === n, towers = front ? blocks : [];
    const cuts = [-half, ...[...towers].sort((a, b) => a.side - b.side).flatMap((t) => [t.side - t.w / 2, t.side + t.w / 2]), half];
    for (let i = 1; i < cuts.length; i++) {
      const out = (i % 2 ? 0 : 0.1 + towers[0].d / 2) + DEPTH, [a, b] = [cuts[i - 1], cuts[i]], s = Math.sin(w.f.yaw), c = Math.cos(w.f.yaw);
      const point = (side, y) => [w.f.x + c * side + s * out, y, w.f.z - s * side + c * out], uv = (side, y) => spot(w.u + (side + half) * p.scale, w.v + (w.h - y) * p.scale);
      quad([point(a, 0), point(b, 0), point(b, w.h), point(a, w.h)], [uv(a, 0), uv(b, 0), uv(b, w.h), uv(a, w.h)], rgb(i % 2 ? d.wall : d.tower));
    }
  }
  const plants = (list, model) => list.filter(([x, z]) => near(x, z, 12)).map(([x, z, yaw, scale]) => ({ model, x, z, yaw, scale }));
  return { name: p.name, shade, lit, plants: [...plants(PROPS.trees, 'tree_mango_far'), ...plants(PROPS.palms, 'palm_far')], ground: { color: GRASS, x: (p.x0 + p.x1) / 2, z: (p.z0 + p.z1) / 2 } };
});
const dir = mkdtempSync(join(tmpdir(), 'bake-light-')), file = join(dir, 'scene.json');
writeFileSync(file, JSON.stringify({ size: SIZE, range: RANGE, bounce: BOUNCE, sun: DAY_SUN, gate: [GATE.x, GATE.z], places: scene, models: join(root, 'apps/web/public/models'), out: join(root, 'apps/web/public/light') }));
const run = spawnSync(process.env.BLENDER ?? '/Applications/Blender.app/Contents/MacOS/Blender', ['-b', '--factory-startup', '--python-exit-code', '1', '-P', join(root, 'assets/blender/light.py'), '--', file], { encoding: 'utf8', maxBuffer: 1e9 });
rmSync(dir, { recursive: true });
console.log((run.stdout ?? '').split('\n').filter((l) => /^(baked|Error|Traceback|\s+File|\w*Error)/.test(l)).join('\n'));
if (run.status) { console.error((run.stderr ?? '').slice(-3000), run.error ?? ''); process.exit(1); }
