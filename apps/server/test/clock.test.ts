import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockText } from '@iter/shared';
import { startServer } from '../src/index.ts';
import { player, sleep } from './player.ts';

const at = Date.parse('2026-12-25T23:59:00+05:30');

test('everyone is told the same campus time, also after coming back, and midnight passes', async () => {
  let now = at;
  const { port, close } = await startServer({ port: 0, now: () => now });
  try {
    const a = await player(port, 'Asha', 'clock-a'), b = await player(port, 'Bibhu', 'clock-b');
    assert.deepEqual(a.welcome.clock, { now: at, speed: 1 });
    assert.deepEqual(b.welcome.clock, a.welcome.clock);
    a.ws.close();
    now += 60_000;
    const again = await player(port, 'Asha', 'clock-a');
    assert.deepEqual(clockText(again.welcome.clock.now), { day: 'Saturday', time: '12:00 AM IST' });
    // A server that is not for development does not listen.
    b.send({ t: 'clock', minute: 780, speed: 60 });
    await sleep(150);
    assert.ok(!b.log.some((m) => m.t === 'clock'));
    assert.deepEqual((await player(port, 'Chitra', 'clock-c')).welcome.clock, { now, speed: 1 });
  } finally { close(); }
});

test('while developing, one player can set the hour for all of them, and put it back', async () => {
  let now = at;
  const { port, close } = await startServer({ port: 0, now: () => now, devClock: true });
  try {
    const a = await player(port, 'Asha', 'clock-a'), b = await player(port, 'Bibhu', 'clock-b');
    a.send({ t: 'clock', minute: 780, speed: 60 });
    const { clock } = await b.wait('clock');
    assert.deepEqual([clockText(clock.now).time, clock.speed], ['1:00 PM IST', 60]);
    now += 1_000;
    const c = await player(port, 'Chitra', 'clock-a');
    assert.equal(clockText(c.welcome.clock.now).time, '1:01 PM IST');
    a.send({ t: 'clock' });
    assert.equal((await b.wait('clock', (m) => m.clock.speed === 1)).clock.now, now);
  } finally { close(); }
});
