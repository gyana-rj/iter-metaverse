import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE, FENCES, GATE_RADIUS, MAX_RACERS, PITCH, PROPS, ROUTE, ROUTE_LENGTH, SCOOTER, SCOOTER_BAY, START, canMount, drive, fromPitch, gridSpot, inGate, isBlocked, moveWithCollision, onPitch, onRoad, routeAt } from '../src/index.ts';

test('the race route is a closed, unblocked loop of about 415 m', () => {
  assert.ok(Math.abs(ROUTE_LENGTH - 415) < 2, String(ROUTE_LENGTH));
  assert.deepEqual(ROUTE[0], [-23.55, -96.41]);
  assert.deepEqual(ROUTE.at(-1), ROUTE[0]);
  for (let d = 0; d < ROUTE_LENGTH; d += 0.25) {
    const g = routeAt(d);
    assert.ok(!isBlocked(g.x, g.z, 0, 0.9), `blocked ${d} m in`);
    assert.ok(onRoad(g.x, g.z), `off the road ${d} m in`);
  }
  assert.equal(COURSE.length, 12);
  assert.ok(Math.hypot(COURSE[5]!.x + 5.93, COURSE[5]!.z - 75.61) < GATE_RADIUS, 'a gate guards the hairpin');
  COURSE.slice(1).forEach((g, i) => assert.ok(!inGate(g, COURSE[i]!.x, COURSE[i]!.z), 'neighbouring gates do not overlap'));
  for (let i = 0; i < MAX_RACERS; i++) { const g = gridSpot(i); assert.ok(!isBlocked(g.x, g.z, 0) && Math.hypot(g.x - START.x, g.z - START.z) < GATE_RADIUS); }
});

test('a scooter at full speed cannot pass through any fence, even on a slow phone', () => {
  for (const { kind, runs } of FENCES) for (const [[ax, az], [bx, bz]] of runs) for (const side of [-1, 1]) for (const slant of [0, 0.7, -0.7]) {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, yaw = Math.atan2(-(bz - az) * side, (bx - ax) * side) , nx = Math.sin(yaw), nz = Math.cos(yaw);
    const p = { x: mx - nx * 3, y: 0, z: mz - nz * 3 };
    if (isBlocked(p.x, p.z, 0)) continue;
    const dx = Math.sin(yaw + slant), dz = Math.cos(yaw + slant), len = Math.hypot(bx - ax, bz - az);
    for (let i = 0; i < 6; i++) {
      moveWithCollision(p, dx * SCOOTER.road * 0.1, dz * SCOOTER.road * 0.1);
      const along = ((p.x - mx) * (bx - ax) + (p.z - mz) * (bz - az)) / len;
      if (Math.abs(along) > len / 2 - 0.5) break; // slid off the end of this fence
      assert.ok((p.x - mx) * nx + (p.z - mz) * nz < 0, `${kind} fence crossed`);
    }
  }
});

test('scooters are quick on roads, slow on grass, and lose speed against walls', () => {
  const run = (x: number, z: number, yaw: number, seconds: number) => { const p = { x, y: 0, z, yaw, speed: 0 }; for (let t = 0; t < seconds; t += 1 / 60) drive(p, 1, 0, 1 / 60); return p; };
  const road = routeAt(5);
  assert.ok(run(road.x, road.z, road.yaw, 1.6).speed > 10);
  const grass = { x: -40, z: 60 };
  assert.ok(!onRoad(grass.x, grass.z) && !isBlocked(grass.x, grass.z, 0, 3));
  assert.ok(run(grass.x, grass.z, 0, 1.5).speed <= SCOOTER.grass);
  const wall = { x: 64, y: 0, z: 35, yaw: 0, speed: 16 }; // straight at E-Block
  for (let i = 0; i < 120; i++) drive(wall, 1, 0, 1 / 60);
  assert.ok(Math.abs(wall.speed) < 2, `still doing ${wall.speed}`);
  const { z } = wall;
  for (let i = 0; i < 60; i++) drive(wall, -1, 0, 1 / 60);
  assert.ok(wall.z < z - 1, 'and can back away');
});

test('scooters stay off the pitch and are found where they are parked', () => {
  const [x, z] = fromPitch(0, PITCH.d / 2 + 3), [cx, cz] = fromPitch(0, 0);
  for (let a = 0; a < 7; a += 0.2) {
    const p = { x, y: 0, z, yaw: Math.atan2(cx - x, cz - z) + Math.sin(a) * 0.8, speed: 7 };
    for (let i = 0; i < 200; i++) { drive(p, 1, Math.sin(a + i / 20), 1 / 30); assert.ok(!onPitch(p.x, p.z)); }
  }
  assert.ok(canMount(PROPS.scooters[8]![0] + 1.5, PROPS.scooters[8]![1]));
  assert.ok(canMount(SCOOTER_BAY.x, SCOOTER_BAY.z + 2) && canMount(START.x, START.z));
  assert.ok(!canMount(cx, cz) && !canMount(-40, 60));
});
