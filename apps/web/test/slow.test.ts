import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slowWatch } from '../src/slow.ts';

/** Plays `seconds` at `fps` and says whether the alarm went off. */
const play = (watch: ReturnType<typeof slowWatch>, fps: number, seconds: number) => Array.from({ length: Math.ceil(fps * seconds) }, () => watch(1 / fps)).some(Boolean);

test('a phone below 30 FPS for five seconds is slow; shorter dips and hidden tabs are not', () => {
  assert.equal(play(slowWatch(), 20, 4.5), false);
  assert.equal(play(slowWatch(), 20, 5.3), true);
  assert.equal(play(slowWatch(), 40, 20), false);
  const dips = slowWatch();
  for (let i = 0; i < 5; i++) assert.equal(play(dips, 20, 3) || play(dips, 60, 2.1), false);
  const hidden = slowWatch();
  assert.equal(play(hidden, 20, 4) || hidden(8) || play(hidden, 20, 4), false);
});
