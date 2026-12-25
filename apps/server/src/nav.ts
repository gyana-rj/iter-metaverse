import { BRIDGE, CAMP_SAFE, STREAM, WATER_WIDTH, WOODS_BOUNDS, campDistance, inWoods, isBlocked, lineDistance, woodsHeight } from '@iter/shared';

export interface Spot { x: number; z: number }
const { abs, ceil, hypot, round } = Math;
/** Half the width of a hunter: it never comes closer to a trunk, a rail or a wall. */
const GIRTH = 0.45;
const onBridge = (x: number, z: number) => abs(x - BRIDGE.x) < 0.7 && abs(z - BRIDGE.z) < BRIDGE.len / 2 + 0.8;
/** Where a hunter may stand: in the woods, outside the camp, dry, and not in anything solid. */
export const mayStand = (x: number, z: number) => inWoods(x) && campDistance(x, z) > CAMP_SAFE + 0.6 && (onBridge(x, z) || lineDistance(x, z, STREAM) > WATER_WIDTH / 2 + 0.3) && !isBlocked(x, z, onBridge(x, z) ? BRIDGE.deck : woodsHeight(x, z), GIRTH);
/** Nothing in the way of walking straight there. */
export function clear(a: Spot, b: Spot) {
  const n = ceil(hypot(b.x - a.x, b.z - a.z) / 0.2);
  for (let i = 1; i <= n; i++) if (!mayStand(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false;
  return true;
}

// One place a metre, worked out the first time something walks there.
const X0 = WOODS_BOUNDS[0], Z0 = WOODS_BOUNDS[1], N = WOODS_BOUNDS[2] - WOODS_BOUNDS[0] + 1;
const STEPS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
const exits = new Int16Array(N * N).fill(-1);
const at = (i: number): Spot => ({ x: X0 + (i % N), z: Z0 + Math.floor(i / N) });
function exitsOf(i: number) {
  if (exits[i]! >= 0) return exits[i]!;
  const p = at(i);
  let bits = 0;
  if (mayStand(p.x, p.z)) STEPS.forEach(([dx, dz], k) => { if (clear(p, { x: p.x + dx, z: p.z + dz })) bits |= 1 << k; });
  return (exits[i] = bits);
}
/** The nearest grid place that can be walked to in a straight line. */
function join(p: Spot) {
  let best = -1, near = Infinity;
  const cx = round(p.x - X0), cz = round(p.z - Z0);
  for (let i = cx - 2; i <= cx + 2; i++) for (let j = cz - 2; j <= cz + 2; j++) {
    if (i < 0 || j < 0 || i >= N || j >= N) continue;
    const c = j * N + i, q = at(c), d = hypot(q.x - p.x, q.z - p.z);
    if (d < near && exitsOf(c) && clear(q, p)) { near = d; best = c; }
  }
  return best;
}

const cost = new Float32Array(N * N), from = new Int32Array(N * N);
/** A way round everything (A*), or undefined. `to` itself may be where no hunter can stand: then it ends beside it. */
export function findPath(a: Spot, b: Spot): Spot[] | undefined {
  const start = join(a);
  let goal = join(b);
  if (goal < 0) { // the player stands against a trunk or in the stream
    let near = 3.2;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const x = round(b.x - X0) + i, z = round(b.z - Z0) + j, d = hypot(X0 + x - b.x, Z0 + z - b.z); if (x >= 0 && z >= 0 && x < N && z < N && d < near && exitsOf(z * N + x)) { near = d; goal = z * N + x; } }
  }
  if (start < 0 || goal < 0) return undefined;
  cost.fill(Infinity);
  const end = at(goal), heap: [number, number][] = [[0, start]];
  cost[start] = 0;
  while (heap.length) {
    const [f, c] = heap[0]!, last = heap.pop()!;
    if (heap.length) { // sink the last one from the top
      let i = 0;
      for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1]![0] < heap[k]![0]) k++; if (heap[k]![0] >= last[0]) break; heap[i] = heap[k]!; i = k; }
      heap[i] = last;
    }
    if (c === goal) break;
    const p = at(c);
    if (f > cost[c]! + hypot(end.x - p.x, end.z - p.z) + 1e-3) continue; // an older, longer way here
    const bits = exitsOf(c);
    STEPS.forEach(([dx, dz], k) => {
      if (!(bits & (1 << k))) return;
      const n = c + dx + dz * N, g = cost[c]! + (k < 4 ? 1 : Math.SQRT2);
      if (g >= cost[n]! || !exitsOf(n)) return;
      cost[n] = g;
      from[n] = c;
      const q = at(n), item: [number, number] = [g + hypot(end.x - q.x, end.z - q.z), n];
      let i = heap.push(item) - 1;
      while (i) { const up = (i - 1) >> 1; if (heap[up]![0] <= item[0]) break; heap[i] = heap[up]!; i = up; }
      heap[i] = item;
    });
  }
  if (cost[goal] === Infinity) return undefined;
  const out: Spot[] = [];
  for (let c = goal; c !== start; c = from[c]!) out.push(at(c));
  return out.reverse();
}
