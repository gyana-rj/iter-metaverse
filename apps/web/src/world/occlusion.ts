import { BUILDINGS, GATE } from '@iter/shared';
import type { Vector3 } from 'three';
import { piers, stairhead } from './Buildings.tsx';

type Block = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
const ROOF_BAND = 0.55, LEDGE = 0.4; // trim that sticks out past the plain boxes
/** Buildings, each with an outer box first so most of campus is ruled out in one test, plus the Main Gate. */
const GROUPS: { outer: Block; parts: Block[] }[] = BUILDINGS.map((b) => {
  const parts = b.boxes.map(([x0, z0, x1, z1]): Block => [x0 - LEDGE, 0, z0 - LEDGE, x1 + LEDGE, b.height + ROOF_BAND, z1 + LEDGE]);
  const [x0, z0, x1, z1] = b.boxes[0]!, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, head = stairhead(b);
  parts.push([cx - head.w / 2, 0, cz - head.d / 2, cx + head.w / 2, b.height + head.h, cz + head.d / 2]);
  const c = Math.abs(Math.cos(b.sign.yaw)), s = Math.abs(Math.sin(b.sign.yaw));
  for (const p of piers(b)) {
    const hx = (p.w * c + p.d * s) / 2, hz = (p.w * s + p.d * c) / 2;
    parts.push([p.x - hx, 0, p.z - hz, p.x + hx, p.h, p.z + hz]);
  }
  const edge = (i: number, pick: (...n: number[]) => number) => pick(...parts.map((p) => p[i]!));
  return { outer: [edge(0, Math.min), 0, edge(2, Math.min), edge(3, Math.max), edge(4, Math.max), edge(5, Math.max)], parts };
});
const beam: Block = [GATE.x - 6.5, GATE.height, GATE.z - 1.9, GATE.x + 6.5, GATE.height + 2.9, GATE.z + 1.9];
const { tower } = GATE;
for (const b of [beam, [tower.x - 3, 0, tower.z - 3, tower.x + 3, tower.height + 4, tower.z + 3] as Block]) GROUPS.push({ outer: b, parts: [b] });

/** True if the straight line from a to b passes through the box. */
function crosses([x0, y0, z0, x1, y1, z1]: Block, a: Vector3, b: Vector3) {
  let from = 0, to = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, x0, x1], [a.y, b.y - a.y, y0, y1], [a.z, b.z - a.z, z0, z1]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const t0 = (lo - p) / d, t1 = (hi - p) / d;
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
    if (from > to) return false;
  }
  return true;
}
export const blocked = (a: Vector3, b: Vector3) => GROUPS.some((g) => crosses(g.outer, a, b) && g.parts.some((p) => crosses(p, a, b)));
