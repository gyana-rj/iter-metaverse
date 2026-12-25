import { BOUNDS, COLLIDERS, OVERHANGS, type Solid } from './campusLayout.ts';
import { GATE_FENCES, GATE_FURNITURE } from './gate.ts';
import { OPEN_LEAF, WOODS_BOUNDS, WOODS_SOLIDS, fromBackGate, inWoods, woodsHeight } from './woods.ts';

export const PLAYER_RADIUS = 0.45;
/** Leaderboard stand beside the noticeboard. It is ours, not the map's, so its collider lives here. */
export const LEADERBOARD = { x: 91.4, z: 81.6 } as const;
/** One leaf of the Back Gate stands open, so the wall pieces across it are left out. */
const inOpening = ([x0, z0, x1, z1]: Solid) => { const { out, along } = fromBackGate((x0 + x1) / 2, (z0 + z1) / 2); return Math.abs(out) < 1 && Math.abs(along - OPEN_LEAF.s) < OPEN_LEAF.half; };
/** Both places share one grid: they are far apart. */
const SOLIDS: readonly Solid[] = [...WOODS_SOLIDS, ...COLLIDERS.filter((s) => !inOpening(s)), ...GATE_FENCES.map((f) => f.solid), ...GATE_FURNITURE, [LEADERBOARD.x - 1.5, LEADERBOARD.z - 0.3, LEADERBOARD.x + 1.5, LEADERBOARD.z + 0.3, 2.6]];
/** Anything this much higher than your feet is a step, not a wall. */
export const STEP_HEIGHT = 0.5;
const CELL = 8;
const REACH = 1;

const grid = new Map<number, Solid[]>();
const cellKey = (i: number, j: number) => i * 4096 + j;
const NONE: Solid[] = [];
for (const s of SOLIDS)
  for (let i = Math.floor((s[0] - REACH) / CELL); i <= Math.floor((s[2] + REACH) / CELL); i++)
    for (let j = Math.floor((s[1] - REACH) / CELL); j <= Math.floor((s[3] + REACH) / CELL); j++) {
      const list = grid.get(cellKey(i, j));
      if (list) list.push(s);
      else grid.set(cellKey(i, j), [s]);
    }
const near = (x: number, z: number) => grid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE;
const boundsAt = (x: number) => (inWoods(x) ? WOODS_BOUNDS : BOUNDS);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Height of the floor under a point for someone whose feet are at `y`. */
export function groundAt(x: number, z: number, y: number): number {
  let top = inWoods(x) ? woodsHeight(x, z) : 0;
  for (const s of near(x, z))
    if (s[4] <= y + STEP_HEIGHT && s[4] > top && x >= s[0] && x <= s[2] && z >= s[1] && z <= s[3]) top = s[4];
  return top;
}

/** True if a circle at (x, z) with feet at `y` overlaps a wall or leaves the place it is in. */
export function isBlocked(x: number, z: number, y: number, radius = PLAYER_RADIUS): boolean {
  const b = boundsAt(x);
  if (x < b[0] + radius || x > b[2] - radius || z < b[1] + radius || z > b[3] - radius) return true;
  return near(x, z).some((s) => {
    if (s[4] <= y + STEP_HEIGHT) return false;
    return Math.hypot(x - clamp(x, s[0], s[2]), z - clamp(z, s[1], s[3])) < radius;
  });
}

/** True inside an upper floor that players can walk under. Only the camera needs this. */
export const hitsCeiling = (x: number, z: number, y: number) => OVERHANGS.some((o) => y > o[4] - 0.4 && y < o[5] && x > o[0] && x < o[2] && z > o[1] && z < o[3]);

/** Moves `p` by (dx, dz), sliding along walls and staying in bounds. Mutates `p`. */
export function moveWithCollision(p: { x: number; y: number; z: number }, dx: number, dz: number): void {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.3)), b = boundsAt(p.x);
  for (let n = 0; n < steps; n++) {
    const fromX = p.x, fromZ = p.z;
    p.x += dx / steps;
    p.z += dz / steps;
    // Two passes settle inside corners where one push leads into another box.
    for (let pass = 0; pass < 2; pass++)
      for (const s of near(p.x, p.z)) {
        if (s[4] <= p.y + STEP_HEIGHT) continue;
        const ox = p.x - clamp(p.x, s[0], s[2]), oz = p.z - clamp(p.z, s[1], s[3]);
        const d = Math.hypot(ox, oz);
        if (d >= PLAYER_RADIUS || d === 0) continue;
        p.x += (ox / d) * (PLAYER_RADIUS - d);
        p.z += (oz / d) * (PLAYER_RADIUS - d);
      }
    p.x = clamp(p.x, b[0] + PLAYER_RADIUS, b[2] - PLAYER_RADIUS);
    p.z = clamp(p.z, b[1] + PLAYER_RADIUS, b[3] - PLAYER_RADIUS);
    if (isBlocked(p.x, p.z, p.y, PLAYER_RADIUS - 0.05)) {
      p.x = fromX;
      p.z = fromZ;
      return;
    }
  }
}
