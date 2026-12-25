import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS, gainOf, musicReach, readLevels } from '../src/levels.ts';

test('sliders start at 60, 80 and 100%, where everything sounds as mixed, and 0 is silence', () => {
  assert.deepEqual(LEVELS, { ambience: 0.6, effects: 0.8, voices: 1 });
  for (const c of ['ambience', 'effects', 'voices'] as const) { assert.equal(gainOf(c, LEVELS[c]), 1); assert.equal(gainOf(c, 0), 0); }
});
test('stored levels come back, and broken ones become the default', () => {
  assert.deepEqual(readLevels('{"ambience":0,"effects":0.35,"voices":1}'), { ambience: 0, effects: 0.35, voices: 1 });
  assert.deepEqual(readLevels('{"ambience":7,"effects":"loud"}'), LEVELS);
  for (const bad of [null, 'null', '', '{', '3', '[]']) assert.deepEqual(readLevels(bad), LEVELS);
});
test('the party is full round the fire, fades all the way, and is gone at 30 m', () => {
  assert.equal(musicReach(5), 1);
  for (let d = 12; d < 30; d++) assert.ok(musicReach(d + 1) < musicReach(d));
  assert.equal(musicReach(30), 0);
  assert.equal(musicReach(80), 0);
});
