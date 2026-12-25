import {
  BRIDGE, CAMP, CLEARING, HUT, LAMPS, LANTERN_SPOTS, LOGS, LOOP, MEADOW, PATH_WIDTH, RAILS, ROCKS, STREAM, TREES, WOODS_GATE,
  cellRandom, inHall, lineDistance, pathDistance, scatter, woodsHeight,
} from '@iter/shared';

export interface Spot { x: number; y: number; z: number; yaw: number; scale: number }
export type Plan = Record<string, Spot[]>;
const { hypot, PI } = Math;

/** Every model and where its copies stand. Trees, rocks, logs, lamps and buildings come from the shared layout, because they are solid; small plants are only seen. */
export function planting(): Plan {
  const plan: Plan = {};
  const SMALL = new Set(['fern', 'autumn_bush', 'meadow_bush', 'grass_tuft', 'pine_cone']);
  const lanterns = LANTERN_SPOTS.flat(); // nothing may grow over a place for an old lantern
  const add = (kind: string, x: number, z: number, yaw: number, scale: number, sink = 0) => SMALL.has(kind) && (hypot(x - CAMP.x, z - CAMP.z) < CAMP.r - 0.4 || lanterns.some((l) => hypot(l.x - x, l.z - z) < (kind === 'grass_tuft' ? 0.6 : 1.5))) ? 0 : (plan[kind] ??= []).push({ x, y: woodsHeight(x, z) - sink * scale, z, yaw, scale });
  for (const t of TREES) {
    add(t.kind, t.x, t.z, t.yaw, t.scale);
    if (t.r > 0.42 && Math.abs(t.x - 2000) < 92 && Math.abs(t.z) < 92) add('roots', t.x, t.z, t.yaw * 2, t.r / 0.55, 0.02);
  }
  for (const r of ROCKS) add(r.kind, r.x, r.z, r.yaw, r.scale, 0.12);
  for (const l of LOGS) add('log', l.x, l.z, l.yaw, 1, 0.04);
  for (const l of LAMPS) for (const part of ['path_lamp', 'path_lamp_glass']) add(part, l.x, l.z, l.yaw, 1);
  add('hut', HUT.x, HUT.z, 0, 1);
  add('woods_gate', WOODS_GATE.x, WOODS_GATE.z, WOODS_GATE.yaw, 1);
  plan.footbridge = [{ x: BRIDGE.x, y: BRIDGE.deck, z: BRIDGE.z, yaw: 0, scale: 1 }];
  for (const r of RAILS) add('bank_rail', r.x, r.z, 0, 1);

  const water = (x: number, z: number) => lineDistance(x, z, STREAM), offPath = (x: number, z: number, gap: number) => pathDistance(x, z) > PATH_WIDTH / 2 + gap;
  const meadow = (x: number, z: number) => hypot(x - MEADOW.x, z - MEADOW.z), clearing = (x: number, z: number) => hypot(x - CLEARING.x, z - CLEARING.z), hut = (x: number, z: number) => hypot(x - HUT.x, z - HUT.z);
  scatter(1.7, 31, 0, (x, z, rnd) => {
    const k = rnd(), size = rnd(), yaw = rnd() * 6.28;
    if (k > 0.55 || inHall(x, z) || meadow(x, z) < 17 || clearing(x, z) < 15 || hut(x, z) < 4.5) return;
    const d = pathDistance(x, z);
    if (d > PATH_WIDTH / 2 + 0.35 && water(x, z) > 3.2 && k < (d < 7 ? 0.55 : 0.2)) add('fern', x, z, yaw, 0.75 + size * 0.95);
  });
  scatter(3.2, 32, 4, (x, z, rnd) => {
    const k = rnd(), size = rnd(), yaw = rnd() * 6.28, w = water(x, z);
    if (k < (w < 10 ? 0.5 : clearing(x, z) > 13 && clearing(x, z) < 21 ? 0.3 : 0.018) && w > 2.7 && !inHall(x, z) && meadow(x, z) > 18 && hut(x, z) > 5 && offPath(x, z, 1)) add('autumn_bush', x, z, yaw, 0.5 + size * 0.5);
  });
  add('autumn_bush', MEADOW.x + 9, MEADOW.z + 7.5, 1, 1.05); // the one rust-coloured shrub of the meadow
  scatter(2.6, 33, 3, (x, z, rnd) => {
    const k = rnd(), size = rnd(), yaw = rnd() * 6.28, m = meadow(x, z), c = clearing(x, z);
    if (k < (m < 21 ? 0.3 : c > 9 && c < 21 ? 0.5 : water(x, z) < 8 ? 0.22 : 0.03) && water(x, z) > 2.9 && !inHall(x, z) && hut(x, z) > 4.5 && offPath(x, z, 0.9) && Math.abs(x - WOODS_GATE.x) > 3) add('meadow_bush', x, z, yaw, 0.5 + size * 0.6);
  });
  scatter(0.62, 34, 2, (x, z, rnd) => {
    const m = meadow(x, z), c = clearing(x, z);
    if (m > 21 && c > 18 && hut(x, z) > 9) return;
    const k = rnd(), size = rnd();
    if (k < (m < 18 ? 0.95 : 0.45) && hut(x, z) > 3.6 && offPath(x, z, 0.05)) add('grass_tuft', x, z, k * 40, 0.42 + size * 0.5);
  });
  LOOP.forEach(([x, z], i) => {
    // Grass along both edges of the path and on the banks, and cones on the ground under the pines.
    const rnd = cellRandom(i, 0, 35);
    for (let n = 0; n < 5; n++) {
      const a = rnd() * 6.28, r = 1.2 + rnd() * 1.6, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, cone = n < 2 ? rnd() < 0.5 : false;
      if (water(px, pz) > 3 && !(Math.abs(px - BRIDGE.x) < 2 && Math.abs(pz - BRIDGE.z) < 6) && (cone || (!inHall(px, pz) && offPath(px, pz, 0.05)))) add(cone ? 'pine_cone' : 'grass_tuft', px, pz, a, cone ? 0.8 + rnd() * 0.35 : 0.55 + rnd() * 0.5);
    }
  });
  STREAM.forEach(([x, z], i) => {
    const rnd = cellRandom(i, 1, 36);
    for (let n = 0; n < 9; n++) { const a = rnd() * 2 * PI, r = 2.6 + rnd() * 2.4, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (water(px, pz) > 2.5 && x < 2110 && offPath(px, pz, 0.2)) add('grass_tuft', px, pz, a, 0.8 + rnd()); }
  });
  STREAM.forEach(([x, z], i) => {
    // Small stones in the water, below the size that is solid, and rust bushes on the banks.
    const rnd = cellRandom(i, 2, 37);
    for (let n = 0; n < 5; n++) { const a = rnd() * 2 * PI, r = 0.4 + rnd() * 2, s = 0.22 + rnd() * 0.3, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (x < 2110 && Math.abs(px - BRIDGE.x) > 1.6) add(rnd() < 0.5 ? 'rock_a' : 'rock_b', px, pz, a * 3, s, -0.45); }
    const a = rnd() * 2 * PI, r = 3 + rnd() * 1.6, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    if (rnd() < 0.75 && x < 2100 && water(px, pz) > 2.6 && offPath(px, pz, 0.8)) add('autumn_bush', px, pz, a * 5, 0.5 + rnd() * 0.55);
  });
  return plan;
}
