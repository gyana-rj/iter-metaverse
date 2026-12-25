import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BARRIER, CHECK_MS } from '@iter/shared';
import { type Caller, POSTS, beat, duty, isOpen, welcome } from '../src/gate/guards.ts';

const caller = (id: number, over: Partial<Caller> = {}): Caller => ({ id, x: BARRIER.x, z: BARRIER.z - 1, cleared: false, ...over });

test('a guard stops, checks, waves in and later salutes, and each looks after their own people', () => {
  const said = new Map<number, number>(), of = (side: 0 | 1, people: Caller[], now: number) => duty(POSTS[side], side, people, now, said);
  assert.equal(of(0, [caller(4)], 0).what, 'stop');
  assert.equal(of(1, [caller(4)], 0).what, 'idle', 'the other one only looks');
  assert.equal(of(1, [caller(4)], 0).to?.id, 4);
  assert.equal(of(0, [caller(4, { checkedAt: 100 }), caller(6)], 100 + CHECK_MS - 1).what, 'check');
  const inside = caller(4, { cleared: true, checkedAt: 100, inAt: 2_100 });
  assert.equal(of(0, [inside], 2_200).what, 'wave');
  assert.equal(of(0, [inside, caller(6)], 6_000).to?.id, 6, 'then the next one');
  assert.equal(of(0, [inside], 20_000).what, 'salute');
  assert.equal(of(0, [inside], 20_500).what, 'salute');
  assert.equal(of(0, [inside], 23_000).what, 'idle', 'once, not all the time');
  assert.equal(duty(POSTS[2], null, [caller(2)], 0, new Map()).what, 'idle', 'the guard in the booth stops nobody');
});

test('the booms open for people with a card and look closed to whoever has to show one', () => {
  const passing = caller(1, { cleared: true, z: BARRIER.z - 4 });
  assert.ok(isOpen([passing], true));
  assert.ok(!isOpen([passing], false));
  assert.ok(!isOpen([caller(1)], false));
});

test('the walk along the closed road never jumps, and the welcome says the name', () => {
  for (let t = 0; t < 40; t += 0.05) assert.ok(Math.abs(beat(t).x - beat(t + 0.05).x) < 0.06, `at ${t}`);
  for (const visitor of [true, false]) for (let n = 0; n < 3; n++) assert.match(welcome('Asha', visitor, n), /Asha/);
});
