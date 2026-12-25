import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEER, FOX, foot, pose, stride } from '../src/woods/gait.ts';

test('a foot on the ground moves back as fast as the animal moves on, and never jumps', () => {
  for (const b of [DEER, FOX]) for (const pace of [1, 2]) {
    const duty = b.duty[pace - 1]!, swing = b.swing[pace - 1]!, long = stride(b, pace), x = (p: number) => -b.hind * Math.sin(foot(p, duty).swing * swing);
    // Over the time it is down the foot travels, seen from the body, what the body travels over the ground.
    assert.ok(Math.abs(x(0) - x(duty - 1e-6) - long * duty) < 0.01);
    for (let p = 0; p < 1; p += 0.01) {
      assert.ok(Math.abs(x(p + 0.01) - x(p)) < b.hind * 0.12, 'the foot jumps');
      if (p < duty) assert.equal(foot(p, duty).lift, 0);
      // Slip while down: under 15% of a leg at worst.
      if (p < duty) assert.ok(Math.abs(x(p) + p * long - x(0)) < b.hind * 0.15);
    }
  }
});
test('standing still nothing swings, and no pose has a broken number', () => {
  const f = { phase: 3.3, graze: 0, look: 0, alarm: 0, t: 5, seed: 1 };
  assert.ok(Math.abs(pose(DEER, { ...f, pace: 0 }).hind_a_l![0]) < 1e-9);
  for (let i = 0; i < 200; i++) for (const v of Object.values(pose(DEER, { phase: i / 7, pace: (i % 21) / 10, graze: (i % 3) / 2, look: 1, alarm: (i % 5) / 4, t: i, seed: 2 })).flat()) assert.ok(Number.isFinite(v) && Math.abs(v) < 2.2);
});
