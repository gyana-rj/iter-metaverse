import { BACK_GATE, BOUNDS, NEIGHBOURS, OUTSIDE, ROADS, lineDistance, type Prop, type Vec2 } from '@iter/shared';
import { contains } from './geo.ts';
import { random } from './labels.ts';

const [X0, Z0, X1, Z1] = BOUNDS;
/** The campus outline pushed out by `out` metres, with a point about every `step`. */
export function around(out: number, step: number): Vec2[] {
  const x0 = X0 - out, z0 = Z0 - out, x1 = X1 + out, z1 = Z1 + out;
  return ([[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]] as const).flatMap(([ax, az, bx, bz]) => {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / step);
    return Array.from({ length: n }, (_, i): Vec2 => [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
  });
}

/** Roads that leave the campus stay open to the eye. */
const roadEnds = [...ROADS.flatMap((r) => [r.points[0]!, r.points.at(-1)!]).filter(([x, z]) => Math.min(x - X0, X1 - x, z - Z0, Z1 - z) < 4), [BACK_GATE.x, BACK_GATE.z] as Vec2];

/** Trees just outside the wall, two loose rows deep. Scenery: nobody can get there. */
export const TREE_LINE: readonly Prop[] = (() => {
  const rnd = random(83);
  return [[5, 9], [15, 12]].flatMap(([out, step]) => around(out!, step!)).map(([x, z]): Prop => [x + (rnd() - 0.5) * 4, z + (rnd() - 0.5) * 4, rnd() * 6.28, 1.15 + rnd() * 0.7])
    .filter(([x, z]) => roadEnds.every(([ex, ez]) => Math.hypot(ex - x, ez - z) > 9) && lineDistance(x, z, OUTSIDE.road) > OUTSIDE.width / 2 + 2.5 && !(x > X0 - 3 && x < X1 + 3 && z > Z0 - 3 && z < Z1 + 3)
      && NEIGHBOURS.every(({ polygon }) => !contains(polygon, x, z) && lineDistance(x, z, polygon) > 3));
})();
