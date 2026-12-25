import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUSES, busAt, busPath, busPose, busesHere, driven } from '@iter/shared';
import { busNear, buses, heardBus, seatPlace, stepBuses } from '../src/bus/state.ts';
import { heardClock } from '../src/clock.ts';

test('a bus is drawn where the server has it, runs on between two messages and never jerks back', () => {
  const at = busAt(20_812, 18 * 60 + 50.5);
  heardClock({ now: at, speed: 1 });
  heardBus([['out', 30, 1], ['parked', 0, 1]]);
  stepBuses(0.016);
  const path = busPath(0, 'out'), there = busPose(path, driven(path, 30).s);
  assert.ok(Math.hypot(buses[0]!.pose.x - there.x, buses[0]!.pose.z - there.z) < 0.3, 'someone who joins late sees it in its place at once');
  assert.ok(buses[0]!.engine && buses[0]!.inside && !buses[0]!.doors && busNear(there.x, there.z, 5) && !busNear(there.x + 60, there.z, 5));
  // The next message has it a little further back, as when it brakes.
  heardClock({ now: at + 1000, speed: 1 });
  heardBus([['out', 29.8, 0.5], ['parked', 0, 1]]);
  for (let i = 0, was = buses[0]!.t; i < 60; i++, was = buses[0]!.t) { stepBuses(0.016); assert.ok(buses[0]!.t >= was); }
  heardBus([['out', 31, 0], ['parked', 0, 1]]);
  stepBuses(0.016);
  assert.ok(buses[0]!.waits && buses[0]!.brake);
  const seat = seatPlace({ bus: 0, seat: 0 });
  assert.ok(Math.hypot(seat.x - buses[0]!.pose.x, seat.z - buses[0]!.pose.z) < 3.3 && seat.yaw === buses[0]!.pose.yaw);
  heardBus([['gone', 0, 1], ['parked', 0, 1]]);
  stepBuses(0.016);
  assert.equal(busesHere.length, 1, 'nothing solid is left where it stood');
  assert.equal(BUSES.length, 2);
});
