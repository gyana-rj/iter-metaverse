import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockText } from '@iter/shared';
import { campusNow, follow, heardClock, wantedClock } from '../src/clock.ts';

test('campus time comes from the server alone, whatever the device thinks', () => {
  assert.equal(campusNow(), undefined, 'not a guess from the device before that');
  const real = Date.now, zone = process.env.TZ, now = Date.parse('2026-12-25T23:59:30+05:30');
  try {
    Date.now = () => 0; // a flat battery: 1970
    for (const tz of ['America/Los_Angeles', 'Pacific/Auckland', 'Asia/Kolkata']) {
      process.env.TZ = tz;
      heardClock({ now, speed: 1 }, 5_000);
      assert.deepEqual(clockText(campusNow(5_000)!), { day: 'Friday', time: '11:59 PM IST' });
      assert.deepEqual(clockText(campusNow(35_000)!), { day: 'Saturday', time: '12:00 AM IST' });
    }
  } finally { Date.now = real; if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
  heardClock({ now: now + 60_000, speed: 1 }, 36_000); // a device that slept is put right
  assert.equal(campusNow(36_000), now + 60_000);
  heardClock({ now, speed: 60 }, 0);
  assert.equal(campusNow(1_000), now + 60_000);
});

test('the light goes the short way round midnight, and arrives', () => {
  assert.ok(follow(1435, 5, 0.1) > 1435);
  assert.ok(follow(5, 1435, 0.1) < 5);
  for (const [a, b] of [[1435, 5], [780, 1050], [0, 720]] as const) {
    let m = a as number;
    for (let i = 0; i < 300; i++) { m = follow(m, b, 1 / 60); assert.ok(m >= 0 && m < 1440); }
    assert.equal(m, b);
  }
  assert.equal(follow(600, 600.01, 0.016), 600.01, 'in step with the clock from then on');
});

test('an hour to try can be asked for in the address', () => {
  assert.deepEqual(wantedClock('?time=13:00'), { t: 'clock', minute: 780 });
  assert.deepEqual(wantedClock('?time=6:05&speed=60'), { t: 'clock', minute: 365, speed: 60 });
  assert.deepEqual(wantedClock('?time=now'), { t: 'clock' });
  assert.deepEqual(wantedClock('?time=25:00&speed=0'), { t: 'clock' });
  assert.equal(wantedClock('?room=a'), undefined);
});
