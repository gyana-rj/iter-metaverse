import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BACK_GATE, BOUNDS, HUT, LAMPS, LOOP, OPEN_LEAF, PLAYER_RADIUS, TO_CAMPUS, TO_WOODS, TRAILS, TREES, WOODS_BOUNDS, WOODS_WALK, atCrossing, fromBackGate, groundAt, inWoods, isBlocked, moveWithCollision, woodsHeight } from '../src/index.ts';

/** Walks towards each point in turn, as a player would, and returns how far off the line they ever got stuck. */
function walk(points: readonly (readonly [number, number])[]) {
  const [x, z] = points[0]!, p = { x, y: woodsHeight(x, z), z };
  p.y = groundAt(x, z, p.y + 1);
  for (const [tx, tz] of points) {
    for (let i = 0; i < 40 && Math.hypot(tx - p.x, tz - p.z) > 0.3; i++) {
      const d = Math.hypot(tx - p.x, tz - p.z), step = Math.min(0.12, d);
      moveWithCollision(p, ((tx - p.x) / d) * step, ((tz - p.z) / d) * step);
      p.y = groundAt(p.x, p.z, p.y);
    }
    assert.ok(Math.hypot(tx - p.x, tz - p.z) < 0.5, `stuck at ${(p.x - 2000).toFixed(1)}, ${p.z.toFixed(1)} on the way to ${(tx - 2000).toFixed(1)}, ${tz.toFixed(1)}`);
  }
}

test('the whole loop and every side trail can be walked both ways, bridge included', () => {
  for (const line of [LOOP, ...TRAILS]) {
    walk(line);
    walk([...line].reverse());
  }
});

test('the loop takes 5 to 6 minutes at a walk', () => {
  const length = LOOP.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - LOOP[i]![0], z - LOOP[i]![1]), 0);
  assert.ok(length / WOODS_WALK > 300 && length / WOODS_WALK < 360, `${(length / WOODS_WALK / 60).toFixed(1)} minutes`);
});

test('nobody can leave the woods or stand inside a trunk or the hut', () => {
  const [x0, z0, x1, z1] = WOODS_BOUNDS;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 60; n++) {
    const [sx, sz] = LOOP[Math.floor(rnd() * LOOP.length)]!, p = { x: sx, y: groundAt(sx, sz, 99), z: sz };
    if (isBlocked(p.x, p.z, p.y)) continue;
    let way = rnd() * 7;
    for (let i = 0; i < 400; i++) {
      if (i % 25 === 0) way += rnd() * 2 - 1;
      moveWithCollision(p, Math.cos(way) * 0.5, Math.sin(way) * 0.5);
      p.y = groundAt(p.x, p.z, p.y);
      assert.ok(p.x >= x0 + PLAYER_RADIUS && p.x <= x1 - PLAYER_RADIUS && p.z >= z0 + PLAYER_RADIUS && p.z <= z1 - PLAYER_RADIUS, 'left the woods');
    }
    for (const t of TREES) assert.ok(Math.hypot(t.x - p.x, t.z - p.z) > t.r * 0.8, `inside a ${t.kind}`);
    assert.ok(Math.abs(p.x - HUT.x) > HUT.w / 2 || Math.abs(p.z - HUT.z) > HUT.d / 2, 'inside the hut');
  }
});

test('trees and lamps keep off the path, and slopes stay walkable', () => {
  for (const [x, z] of LOOP) {
    for (const t of TREES) assert.ok(Math.hypot(t.x - x, t.z - z) > t.r + 1, `a ${t.kind} on the path at ${x - 2000}, ${z}`);
    for (const l of LAMPS) assert.ok(Math.hypot(l.x - x, l.z - z) > 0.9, 'a lamp on the path');
    assert.ok(Math.abs(woodsHeight(x + 1, z) - woodsHeight(x - 1, z)) / 2 < 0.6, `steep at ${x - 2000}, ${z}`);
  }
});

test('the open leaf of the Back Gate leads across, and the closed one does not', () => {
  const out = { x: Math.sin(BACK_GATE.yaw), z: Math.cos(BACK_GATE.yaw) };
  const through = (x: number, z: number) => {
    const p = { x, y: 0, z };
    for (let i = 0; i < 80 && !atCrossing(p.x, p.z); i++) moveWithCollision(p, -out.x * 0.12, -out.z * 0.12);
    return atCrossing(p.x, p.z);
  };
  assert.ok(through(TO_CAMPUS.x, TO_CAMPUS.z));
  assert.ok(!through(TO_CAMPUS.x - 2 * OPEN_LEAF.s * out.z, TO_CAMPUS.z + 2 * OPEN_LEAF.s * out.x), 'the closed leaf let someone through');
  for (const a of [TO_CAMPUS, TO_WOODS]) {
    assert.ok(!atCrossing(a.x, a.z), 'arriving would send you straight back');
    assert.ok(!isBlocked(a.x, a.z, groundAt(a.x, a.z, 99)));
  }
  assert.ok(TO_CAMPUS.x > BOUNDS[0] && TO_CAMPUS.x < BOUNDS[2] && inWoods(TO_WOODS.x) && !inWoods(TO_CAMPUS.x) && fromBackGate(TO_CAMPUS.x, TO_CAMPUS.z).out > 1);
  const p = { x: TO_WOODS.x, y: woodsHeight(TO_WOODS.x, TO_WOODS.z), z: TO_WOODS.z };
  for (let i = 0; i < 60 && !atCrossing(p.x, p.z); i++) moveWithCollision(p, -0.12, 0);
  assert.ok(atCrossing(p.x, p.z), 'cannot walk back to campus');
});
