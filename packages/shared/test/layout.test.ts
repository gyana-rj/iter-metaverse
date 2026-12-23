import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREAS, BOUNDS, BUILDINGS, CAFETERIA, COLLIDERS, FENCES, GARDEN, GATE, LEADERBOARD, NOTICEBOARD, PROPS, RELIC_SPAWNS, ROADS, TRAVEL, ZONES, groundAt, isBlocked, lineDistance, moveWithCollision } from '../src/index.ts';

test('all 17 OSM features and ten hostels exist', () => {
  assert.equal([...BUILDINGS, ...AREAS].filter((b) => b.id.startsWith('way/')).length, 17);
  for (let i = 1; i <= 10; i++) assert.ok(BUILDINGS.some((b) => b.label === `BH-${i}`), `BH-${i}`);
  assert.ok(BUILDINGS.some((b) => b.label === 'E-BLOCK'));
});

test('ladies hostels are fast-travel zones and floor counts match the photos', () => {
  for (const id of ['lh-1', 'lh-2']) assert.ok(ZONES.find((z) => z.id === id)?.travel, id);
  const floors = Object.fromEntries(BUILDINGS.map((b) => [b.label, b.levels]));
  for (const [label, n] of Object.entries({ CAFETERIA: 5, 'C-BLOCK': 4, 'S-BLOCK': 6, 'DATA SCIENCE': 2, 'E-BLOCK': 5 })) assert.equal(floors[label], n, label);
});

function walkable() {
  const seen = new Set<string>();
  const start = ZONES.find((z) => z.id === 'main-gate')!;
  const queue: [number, number][] = [[Math.round(start.x), Math.round(start.z)]];
  while (queue.length) {
    const [x, z] = queue.pop()!;
    if (seen.has(`${x},${z}`) || isBlocked(x, z, 0)) continue;
    seen.add(`${x},${z}`);
    queue.push([x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]);
  }
  return seen;
}

test('zones, relics and the noticeboard can be walked to from the gate', () => {
  const seen = walkable();
  const spots: (readonly [number, number])[] = [...ZONES.map((z) => [z.x, z.z] as const), ...TRAVEL.map((z) => [z.x, z.z] as const), ...RELIC_SPAWNS, [NOTICEBOARD.x, NOTICEBOARD.z + 2], [LEADERBOARD.x, LEADERBOARD.z + 2]];
  for (const [x, z] of spots) {
    assert.ok(!isBlocked(x, z, 0), `blocked ${x},${z}`);
    assert.ok(seen.has(`${Math.round(x)},${Math.round(z)}`), `unreachable ${x},${z}`);
  }
  assert.ok(RELIC_SPAWNS.length >= 24);
});

test('the leaderboard stand blocks no road or garden path', () => {
  for (const line of [...ROADS.map((r) => ({ points: r.points, half: r.width / 2 })), { points: GARDEN.walkway, half: 1.05 }])
    for (const dx of [-1.7, 0, 1.7]) assert.ok(lineDistance(LEADERBOARD.x + dx, LEADERBOARD.z, line.points) > line.half + 0.3);
});

test('players can walk up to both Cafeteria counters', () => {
  const { front, counters } = CAFETERIA, out = [Math.sin(front.yaw), Math.cos(front.yaw)] as const, seen = walkable();
  assert.deepEqual(counters.map((c) => c.name), ['AMUL PARLOUR', 'MAGGI CENTER']);
  for (const c of counters) {
    assert.ok(isBlocked(c.x, c.z, 0), `${c.name} is solid`);
    // From the plaza straight to the counter: the body stops within reach of it, under the upper floors.
    const p = { x: c.x + out[0] * 4, y: 0, z: c.z + out[1] * 4 };
    assert.ok(seen.has(`${Math.round(p.x)},${Math.round(p.z)}`), `${c.name} plaza is reachable`);
    moveWithCollision(p, -out[0] * 4, -out[1] * 4);
    assert.ok(Math.hypot(p.x - c.x, p.z - c.z) < 1.4, `${c.name}: stopped ${Math.hypot(p.x - c.x, p.z - c.z)} m away`);
  }
});

test('court fences stop players but have a way in', () => {
  const seen = walkable();
  for (const kind of ['futsal', 'basketball', 'cricket']) {
    const [x0, z0, x1, z1] = AREAS.find((a) => a.kind === kind)!.bounds, x = Math.round((x0 + x1) / 2), z = Math.round((z0 + z1) / 2);
    assert.ok(seen.has(`${x},${z}`), `${kind} can be entered`);
    for (const [a, b] of FENCES.find((f) => f.kind === kind)!.runs) assert.ok(isBlocked((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0), `${kind} fence`);
  }
});

test('parked vehicles are solid and keep off the roads', () => {
  assert.equal(PROPS.buses.length, 2);
  assert.ok(PROPS.scooters.length > 7, 'some are parked at the hostels');
  for (const [x, z] of [...PROPS.buses, ...PROPS.scooters]) {
    assert.ok(isBlocked(x, z, 0), `vehicle at ${x}, ${z} is solid`);
    for (const r of ROADS) for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1]!, [bx, bz] = r.points[i]!, dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      assert.ok(Math.hypot(x - ax - t * dx, z - az - t * dz) > r.width / 2, `vehicle at ${x}, ${z} is on ${r.id}`);
    }
  }
});

test('lamps and benches are not inside buildings', () => {
  for (const [x, z] of [...PROPS.lamps, ...PROPS.rings, ...PROPS.benches]) assert.ok(!isBlocked(x, z, 2, 0.1), `${x},${z}`);
});

test('walls stop players at any speed and never trap them', () => {
  const eBlock = BUILDINGS.find((b) => b.label === 'E-BLOCK')!;
  const p = { x: 64, y: 0, z: 35 };
  moveWithCollision(p, 0, 40);
  assert.ok(p.z < eBlock.bounds[1], `tunnelled to ${p.z}`);
  // Random walk: position must stay legal everywhere.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const z of ZONES) {
    const q = { x: z.x, y: 0, z: z.z };
    for (let i = 0; i < 400; i++) {
      moveWithCollision(q, (rnd() - 0.5) * 3, (rnd() - 0.5) * 3);
      assert.ok(!isBlocked(q.x, q.z, 0, 0.39), `${z.id} stuck at ${q.x},${q.z}`);
    }
  }
  const out = { x: GATE.x, y: 0, z: BOUNDS[1] + 3 };
  moveWithCollision(out, 0, -50);
  assert.ok(out.z >= BOUNDS[1]);
});

test('garden terraces are climbable steps', () => {
  const steps = COLLIDERS.filter((c) => c[4] <= 1.2);
  assert.ok(steps.length >= 8);
  const p = { x: 32.5, y: 0, z: 70 };
  for (let i = 0; i < 40; i++) {
    moveWithCollision(p, 0.2, 0);
    p.y = groundAt(p.x, p.z, p.y);
  }
  assert.equal(p.y, 1.2);
});
