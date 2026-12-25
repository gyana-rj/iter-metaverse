import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOUNDS, COURSE, GATE, GATE_FENCES, HALL, LANES, MAX_Y, PLACES, SLIP_DESK, fromHall, hitsCeiling, onRoad, placeAt, toHall, PITCH, START, TRAVEL, YARD, ZONES, gridSpot, inYard, isBlocked } from '../src/index.ts';

const CELL = 0.2, spawn = ZONES.find((z) => z.id === 'main-gate')!;
const [minX, minZ, maxX, maxZ] = BOUNDS, W = Math.ceil((maxX - minX) / CELL), H = Math.ceil((maxZ - minZ) / CELL);
/** Every spot that can be reached from the spawn, for someone `radius` wide with their feet at `y`. */
function flood(radius: number, y: number, allowed: (x: number, z: number) => boolean = () => true) {
  const seen = new Uint8Array(W * H), at = (x: number, z: number) => Math.round((x - minX) / CELL) * H + Math.round((z - minZ) / CELL), todo = [at(spawn.x, spawn.z)];
  seen[todo[0]!] = 1;
  while (todo.length) {
    const n = todo.pop()!, i = Math.floor(n / H), j = n % H;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]] as const) {
      const m = a * H + b, x = minX + a * CELL, z = minZ + b * CELL;
      if (a < 0 || b < 0 || a >= W || b >= H || seen[m] || isBlocked(x, z, y, radius) || !allowed(x, z)) continue;
      seen[m] = 1;
      todo.push(m);
    }
  }
  return { has: (x: number, z: number) => seen[at(x, z)] === 1, spots: () => [...seen.keys()].filter((n) => seen[n]).map((n) => [minX + Math.floor(n / H) * CELL, minZ + (n % H) * CELL] as const) };
}
const inGateway = (x: number, z: number) => Math.abs(x - GATE.x) < GATE.opening / 2 && Math.abs(z - GATE.z) < GATE.depth / 2;

test('the gateway is the only way from the road onto campus: close it and nothing behind it can be reached', () => {
  // As thin as the server's own wall check, on the ground.
  const open = flood(0.15, 0), shut = flood(0.15, 0, (x, z) => !inGateway(x, z));
  assert.ok(open.has(START.x, START.z) && open.has(PITCH.x - 12, PITCH.z), 'with a card everything is reachable');
  assert.deepEqual(shut.spots().filter(([x, z]) => z > GATE.z - GATE.depth / 2 || x > GATE_FENCES[3]!.solid[2]), []);
});

test('nobody without a card gets out of the yard, not even at the top of a jump', () => {
  // The same rule as legalMove in the server.
  for (const y of [0, 1.3, MAX_Y]) {
    const spots = flood(0.15, y, inYard).spots();
    assert.ok(spots.length > 5000, 'there is room to walk about');
    assert.ok(spots.every(([x, z]) => x <= YARD.east && z <= YARD.north));
  }
  for (const p of [...COURSE, ...Array.from({ length: 8 }, (_, i) => gridSpot(i))]) assert.ok(!inYard(p.x, p.z), 'the course lies inside');
  assert.deepEqual(TRAVEL.filter((z) => inYard(z.x, z.z)).map((z) => z.id), ['main-gate', 'bh-7']);
});

test('everything that was open to walk to still is, through the gate', () => {
  const open = flood(0.45, 0);
  for (const z of TRAVEL) assert.ok([-1, 0, 1].some((a) => [-1, 0, 1].some((b) => open.has(z.x + a, z.z + b))), z.id);
});

test('the fee hall opens only through its door, and reaches the desk and every place in the lines but not the clerks', () => {
  const free = flood(0.45, 0), shut = flood(0.45, 0, (x, z) => { const { u, v } = toHall(x, z); return !(v > -0.2 && v < 0.6 && u > HALL.door.u0 && u < HALL.door.u1); });
  const inside = (f: typeof free) => f.spots().filter(([x, z]) => { const { u, v } = toHall(x, z); return v > 0.6 && v < 12.5 && Math.abs(u) < 9; });
  assert.ok(inside(free).length > 1000);
  assert.deepEqual(inside(shut), []);
  assert.ok(inside(free).every(([x, z]) => toHall(x, z).v < HALL.counter));
  for (const { u, v } of [SLIP_DESK, ...LANES.flatMap((_, l) => Array.from({ length: PLACES }, (_, n) => placeAt(l, n)))]) { const { x, z } = fromHall(u, v); assert.ok(!isBlocked(x, z, 0) && free.has(x, z), `${u}, ${v}`); }
  // The lines are inside, and the time trial's road stays clear of the door.
  const { x, z } = fromHall((HALL.door.u0 + HALL.door.u1) / 2, -1);
  assert.ok(!onRoad(x, z, 0.5));
  // The camera is stopped by the ceiling and the wall over the door, and not by the air of the room.
  const spot = (u: number, v: number, y: number) => { const p = fromHall(u, v); return hitsCeiling(p.x, p.z, y); };
  assert.ok(spot(0, 5, 3.2) && spot(-2, 0.2, 2.6) && !spot(0, 5, 2.9) && !spot(-2, -1, 2.9));
});
