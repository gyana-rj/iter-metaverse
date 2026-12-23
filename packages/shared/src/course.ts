import { ROADS, type Vec2 } from './campusLayout.ts';

export const COURSE_NAME = 'Gate to Library Loop';
export const GATE_RADIUS = 5;
/** Checkpoints before the finish. With 11, one sits on the hairpin at half way, so nobody can cut it. */
export const GATES = 11;
/** Seconds between two points of a recorded ghost. */
export const GHOST_STEP = 0.1;
export const MAX_RACERS = 8;

const road = (n: number) => ROADS.find((r) => r.id === `way/7038070${n}`)!.points;
const same = (a: Vec2, b: Vec2) => a[0] === b[0] && a[1] === b[1];
/** Part of the roundabout, in its own point order. */
function around(from: Vec2, to: Vec2): Vec2[] {
  const ring = road(39).slice(0, -1), out: Vec2[] = [];
  const first = ring.findIndex((p) => same(p, from));
  if (first < 0 || !ring.some((p) => same(p, to))) throw new Error('The race route no longer meets the roundabout');
  for (let i = first; ; i++) {
    out.push(ring[i % ring.length]!);
    if (same(out.at(-1)!, to)) return out;
  }
}
const legs = [road(40), around(road(40).at(-1)!, road(38)[0]!), road(38), road(33), around(road(33).at(-1)!, road(41)[0]!), road(41)];
/** The whole loop; its last point is its first. */
export const ROUTE: readonly Vec2[] = legs.flatMap((leg, i) => (i ? leg.slice(1) : leg));
export const ROUTE_LENGTH = ROUTE.reduce((sum, p, i) => (i ? sum + Math.hypot(p[0] - ROUTE[i - 1]![0], p[1] - ROUTE[i - 1]![1]) : 0), 0);

export interface CourseGate { x: number; z: number; yaw: number }
/** The spot `along` metres into the lap, facing the way it goes. */
export function routeAt(along: number): CourseGate {
  let left = along;
  for (let i = 1; i < ROUTE.length; i++) {
    const [ax, az] = ROUTE[i - 1]!, [bx, bz] = ROUTE[i]!, len = Math.hypot(bx - ax, bz - az);
    if (left <= len || i === ROUTE.length - 1) return { x: ax + ((bx - ax) * left) / len, z: az + ((bz - az) * left) / len, yaw: Math.atan2(bx - ax, bz - az) };
    left -= len;
  }
  throw new Error('Empty route');
}
export const START = { ...routeAt(0), yaw: routeAt(10).yaw };
/** Checkpoints in order, then the finish, which is the start again. */
export const COURSE: readonly CourseGate[] = [...Array.from({ length: GATES }, (_, i) => routeAt((ROUTE_LENGTH * (i + 1)) / (GATES + 1))), START];
export const inGate = (g: { x: number; z: number }, x: number, z: number) => Math.hypot(g.x - x, g.z - z) < GATE_RADIUS;
export const atStart = (x: number, z: number) => inGate(START, x, z);
/** Two rows of four behind the start line. */
export function gridSpot(i: number) {
  const side = ((i % 4) - 1.5) * 1.1, back = Math.floor(i / 4) * 1.8, s = Math.sin(START.yaw), c = Math.cos(START.yaw);
  return { x: START.x - c * side - s * back, z: START.z + s * side - c * back };
}
