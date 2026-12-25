import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { ClientMessage, ServerMessage } from '@iter/shared';
import { PITCH, RELIC_SPAWNS, SPRINT_SPEED } from '@iter/shared';
import { WebSocket } from 'ws';
import { startServer } from '../src/index.ts';
import { RelicRush } from '../src/relicRush.ts';
import { autopilot } from './autopilot.ts';

let server: Awaited<ReturnType<typeof startServer>>;
before(async () => { server = await startServer({ openGate: true, port: 0, timings: { countdown: 100, running: 400, podium: 100 } }); });
after(() => server.close());

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
async function join(name: string, room = 'test') {
  const ws = new WebSocket(`ws://localhost:${server.port}/ws`);
  const log: ServerMessage[] = [];
  ws.on('message', (d) => log.push(JSON.parse(d.toString()) as ServerMessage));
  await new Promise((r) => ws.once('open', r));
  const c = {
    ws, log,
    send: (m: ClientMessage) => ws.send(JSON.stringify(m)),
    async wait<T extends ServerMessage['t']>(t: T, ok: (m: Of<T>) => boolean = () => true): Promise<Of<T>> {
      for (let i = 0; i < 200; i++) {
        const hit = log.find((m): m is Of<T> => m.t === t && ok(m as Of<T>));
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error(`${name} never received ${t}`);
    },
  };
  c.send({ t: 'join', name, badge: "CSE '27", hostel: 'BH-1', color: '#e4572e', room });
  const welcome = await c.wait('welcome');
  return { ...c, me: welcome.players.find((p) => p.id === welcome.id)!, welcome };
}

test('two players see each other move, chat, emote, post and leave', async () => {
  const a = await join('Asha'), b = await join('Bibhu');
  assert.equal(b.welcome.players.length, 2);
  await a.wait('joined', (m) => m.player.name === 'Bibhu');
  b.send({ t: 'move', seq: 0, x: b.me.x + 1, y: 0, z: b.me.z, yaw: 1, anim: 1 });
  await a.wait('snap', (m) => m.rows.some((r) => r[0] === b.me.id && Math.abs(r[1] - b.me.x - 1) < 0.02));
  b.send({ t: 'chat', text: '  hi\u0000 <b>there</b>\u202e ' });
  assert.equal((await a.wait('chat')).text, 'hi <b>there</b>');
  b.send({ t: 'emote', id: 2 });
  await a.wait('emote', (m) => m.id === b.me.id && m.emote === 2);
  b.send({ t: 'notice', text: 'Lost ID card near C-Block' });
  assert.equal((await a.wait('notices')).notices[0]!.text, 'Lost ID card near C-Block');
  b.send({ t: 'notice', text: 'again' });
  assert.equal((await b.wait('error')).code, 'rate');
  b.ws.close();
  await a.wait('left', (m) => m.id === b.me.id);
  a.ws.close();
});

test('hair and skin reach the others, and joining without them still works', async () => {
  const a = await join('Old client', 'looks');
  assert.deepEqual([a.me.hair, a.me.skin], ['short', '#bd8459']);
  const ws = new WebSocket(`ws://localhost:${server.port}/ws`), look = { badge: "CSE '27", hostel: 'BH-1', color: '#e4572e', room: 'looks', hair: 'long', skin: '#74442c' };
  await new Promise((r) => ws.once('open', r));
  ws.send(JSON.stringify({ t: 'join', name: 'Bad', ...look, hair: 'mohawk' }));
  ws.send(JSON.stringify({ t: 'join', name: 'New', ...look }));
  const { player } = await a.wait('joined');
  assert.deepEqual([player.name, player.hair, player.skin], ['New', 'long', '#74442c'], 'the invalid join was turned away');
  ws.close();
  a.ws.close();
});

test('speed hacks, wall clips and junk are rejected; teleport works', async () => {
  const a = await join('Cheat', 'cheat');
  a.send({ t: 'move', seq: 0, x: a.me.x, y: 0, z: a.me.z + 200, yaw: 0, anim: 2 });
  const fix = await a.wait('correct');
  assert.ok(Math.abs(fix.z - a.me.z) < 0.01);
  a.send({ t: 'move', seq: fix.seq, x: a.me.x, y: 50, z: a.me.z, yaw: 0, anim: 0 });
  await a.wait('correct', (m) => m.seq === 2);
  a.send({ t: 'teleport', zoneId: 'bh-10' });
  const there = await a.wait('correct', (m) => m.seq === 3);
  assert.ok(there.z > 150);
  // BH-10 is within a few metres; walking into it must be refused.
  a.send({ t: 'move', seq: 3, x: 118, y: 0, z: 201, yaw: 0, anim: 1 });
  await a.wait('correct', (m) => m.seq === 4);
  a.ws.send('{"t":"move","x":"1"}');
  a.ws.send('nonsense');
  await a.wait('error', (m) => m.code === 'invalid');
  a.send({ t: 'chat', text: 'x'.repeat(141) });
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(!a.log.some((m) => m.t === 'chat'));
  a.ws.close();
});

test('honest sprinting is never corrected', async () => {
  const a = await join('Runner', 'run');
  let z = a.me.z;
  for (let i = 0; i < 40; i++) {
    z += (i < 20 ? -1 : 1) * SPRINT_SPEED * 0.05;
    a.send({ t: 'move', seq: 0, x: a.me.x, y: 0, z, yaw: 0, anim: 2 });
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(!a.log.some((m) => m.t === 'correct'));
  a.ws.close();
});

test('a solo Relic Rush runs to the podium and back to idle', async () => {
  const a = await join('Solo', 'rush');
  a.send({ t: 'rush:start' });
  await a.wait('rush', (m) => m.rush.phase === 'countdown');
  assert.equal((await a.wait('rush', (m) => m.rush.phase === 'running')).rush.relics.length, 12);
  await a.wait('rush', (m) => m.rush.phase === 'podium');
  await a.wait('rush', (m) => m.rush.phase === 'idle');
  a.ws.close();
});

test('relics score, respawn elsewhere, and only count while running', () => {
  const rush = new RelicRush({ countdown: 10, running: 100, podium: 10 });
  const all = () => RELIC_SPAWNS.flatMap(([x, z]) => rush.collect({ id: 1, name: 'A', x, z }));
  assert.equal(all().length, 0);
  rush.start(0);
  assert.equal(rush.start(5), false);
  rush.tick(10);
  const got = all().length;
  assert.ok(got > 0);
  const s = rush.state(20);
  assert.equal(s.relics.length, 12);
  assert.equal(new Set(s.relics.map((r) => `${r.x},${r.z}`)).size, 12);
  rush.tick(110);
  assert.deepEqual(rush.state(110).scores, [{ id: 1, name: 'A', score: got }]);
  assert.equal(all().length, 0);
});

test('fast travel to the pitch, join, kick, and leave by teleporting', async () => {
  const a = await join('Striker', 'futsal'), far = await join('Far', 'futsal');
  a.send({ t: 'kick', power: 2 });
  assert.equal((await a.wait('error')).code, 'invalid');
  a.send({ t: 'futsal:join' }); // still at the gate, so refused
  a.send({ t: 'teleport', zoneId: 'futsal' });
  const at = await a.wait('correct');
  a.send({ t: 'futsal:join' });
  const joined = await a.wait('futsal', (m) => m.futsal.slots.length === 4);
  assert.equal(joined.futsal.slots.filter((s) => s.id < 0).length, 3);
  await a.wait('futsal', (m) => m.futsal.phase === 'countdown');
  await far.wait('counts', (m) => m.counts.futsal === 1); // everyone sees how many are playing
  const snap = await a.wait('futsal:snap');
  assert.ok(Math.hypot(snap.ball[0] - PITCH.x, snap.ball[2] - PITCH.z) < 0.1 && snap.bots.length === 3 && at.seq === 1);
  a.send({ t: 'teleport', zoneId: 'main-gate' });
  await far.wait('snap', (m) => m.rows.some((r) => r[0] === a.me.id && r[3] < -100));
  assert.ok(!far.log.some((m) => m.t.startsWith('futsal')), 'players far away are not sent the match');
  await new Promise((r) => setTimeout(r, 150));
  const last = a.log.findLast((m) => m.t === 'futsal') as Of<'futsal'>;
  assert.ok(!last.futsal.slots.some((s) => s.id === a.me.id), 'someone who leaves by fast travel is told they are out');
  a.ws.close();
  far.ws.close();
});

test('scooters: mount only where they are, ride at scooter speed, lose it by teleporting', async () => {
  const a = await join('Rider', 'ride'), b = await join('Watcher', 'ride');
  a.send({ t: 'ride', on: true }); // the gate is not a scooter stand
  a.send({ t: 'teleport', zoneId: 'race-start' });
  const at = await a.wait('correct');
  assert.ok(!a.log.some((m) => m.t === 'ride'));
  a.send({ t: 'ride', on: true });
  assert.equal((await a.wait('ride')).on, true);
  await b.wait('snap', (m) => m.rows.some((r) => r[0] === a.me.id && r[6] === 1));
  const rider = autopilot();
  Object.assign(rider.p, { x: at.x, z: at.z });
  for (let i = 0; i < 90; i++) {
    for (let k = 0; k < 3; k++) rider.step(1 / 60);
    a.send({ t: 'move', seq: 1, x: rider.p.x, y: 0, z: rider.p.z, yaw: rider.p.yaw, anim: 0 });
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(!a.log.some((m) => m.t === 'correct' && m.seq > 1), 'honest riding is never corrected');
  assert.ok(rider.p.speed > SPRINT_SPEED, `reached ${rider.p.speed} m/s`);
  await a.wait('lap', (m) => m.event === 'gate' && m.next === 1);
  a.send({ t: 'move', seq: 1, x: rider.p.x, y: 0, z: rider.p.z + 40, yaw: 0, anim: 0 });
  await a.wait('correct', (m) => m.seq === 2);
  a.send({ t: 'teleport', zoneId: 'c-block' });
  await a.wait('lap', (m) => m.event === 'void');
  assert.equal((await a.wait('ride', (m) => !m.on)).on, false);
  a.ws.close();
  b.ws.close();
});

test('a race lobby opens at the start line and lends a scooter', async () => {
  const a = await join('Racer', 'race');
  a.send({ t: 'race' });
  a.send({ t: 'teleport', zoneId: 'race-start' });
  await a.wait('correct');
  a.send({ t: 'race' });
  const lobby = await a.wait('race');
  assert.equal(lobby.race.phase, 'lobby');
  assert.deepEqual(lobby.race.racers.map((r) => r.name), ['Racer']);
  assert.ok((await a.wait('ride')).on);
  await a.wait('counts', (m) => m.counts['race-start'] === 1);
  a.send({ t: 'ride', on: false });
  await a.wait('race', (m) => m.race.phase === 'idle');
  a.ws.close();
});
