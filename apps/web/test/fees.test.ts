import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HALL, LANES, SLIP_DESK, fromHall, isBlocked, placeAt } from '@iter/shared';
import { DOORSTEP, EXIT, type Spot, mustShow, route } from '../src/fees/walk.ts';

/** Follows a path in small steps and fails if it runs into a wall or rail. */
function follow(from: Spot, next: (at: Spot) => Spot, end: Spot) {
  let at = { ...from };
  for (let i = 0; i < 4_000; i++) {
    if (Math.hypot(end.u - at.u, end.v - at.v) < 0.03) return;
    const to = next(at), d = Math.hypot(to.u - at.u, to.v - at.v), k = Math.min(1, 0.03 / d);
    at = { u: at.u + (to.u - at.u) * k, v: at.v + (to.v - at.v) * k };
    const p = fromHall(at.u, at.v);
    assert.ok(!isBlocked(p.x, p.z, 0, 0.25), `stuck at ${at.u.toFixed(2)}, ${at.v.toFixed(2)}`);
  }
  assert.fail('never arrived');
}

test('the way into every line and out again runs into nothing', () => {
  for (let lane = 0; lane < LANES.length; lane++) {
    for (const from of [DOORSTEP, SLIP_DESK, placeAt((lane + 1) % 3, 0)]) follow(from, (at) => route(at, placeAt(lane, 3)), placeAt(lane, 3));
    let at: Spot = placeAt(lane, 0);
    for (const to of EXIT) { follow(at, () => to, to); at = to; }
  }
  assert.ok(EXIT.at(-1)!.v < 0 && EXIT.at(-1)!.u > HALL.door.u0 && EXIT.at(-1)!.u < HALL.door.u1);
});

test('where few regulars are drawn, nobody seems to wait behind an empty space', () => {
  assert.deepEqual(mustShow([-1, -2, -3, -4]), [-1, -2]);
  assert.deepEqual(mustShow([-1, -2, -3, 7, -4]), [-1, -2, -3]);
});
