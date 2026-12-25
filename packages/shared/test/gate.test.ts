import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOUNDS, COURSE, GATE, GATE_FENCES, MAX_Y, PITCH, START, TRAVEL, YARD, ZONES, gridSpot, inYard, isBlocked } from '../src/index.ts';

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
