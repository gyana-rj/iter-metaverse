import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { BACK_GATE, LOOP, TO_CAMPUS, TO_WOODS, inWoods, woodsHeight } from '@iter/shared';
import { startServer } from '../src/index.ts';
import { player, sleep } from './player.ts';

let server: Awaited<ReturnType<typeof startServer>>;
before(async () => { server = await startServer({ openGate: true, port: 0 }); });
after(() => server.close());

const join = (name: string, room: string, token?: string) => player(server.port, name, room, token);

// Each has a room of its own, so they run side by side.
describe('the woods on the server', { concurrency: true }, () => {
  test('walking through the open leaf leads into the woods and back, and each place hears only its own', async () => {
    const a = await join('Asha', 'woods-a'), b = await join('Bibhu', 'woods-a');
    await a.enter();
    assert.ok(Math.hypot(a.at.x - TO_WOODS.x, a.at.z - TO_WOODS.z) < 1.1);
    await b.wait('place', (m) => m.id === a.id && m.woods);
    await sleep(120);
    a.log.length = b.log.length = 0;
    await sleep(250);
    const rows = (c: typeof a) => new Set(c.log.flatMap((m) => (m.t === 'snap' ? m.rows.map((r) => r[0]) : [])));
    assert.deepEqual([...rows(a)], [a.id]);
    assert.deepEqual([...rows(b)], [b.id]);
    // Someone who joins on campus is not told where the player in the woods is.
    const c = await join('Chandan', 'woods-a'), hidden = c.welcome.players.find((p) => p.id === a.id)!;
    assert.deepEqual([hidden.woods, hidden.x, hidden.y, hidden.z], [true, 0, 0, 0]);
    const told = await a.wait('joined', (m) => m.player.id === c.id);
    assert.deepEqual([told.player.x, told.player.z], [0, 0]);
    await b.enter();
    await a.wait('snap', (m) => m.rows.some((r) => r[0] === b.id));
    a.send({ t: 'lantern', on: false });
    assert.equal((await b.wait('lantern')).id, a.id);
    await a.go(TO_WOODS.x - 8, TO_WOODS.z);
    await a.moved((m) => !inWoods(m.x));
    assert.ok(Math.hypot(a.at.x - TO_CAMPUS.x, a.at.z - TO_CAMPUS.z) < 1.1);
    for (const p of [a, b, c]) p.ws.close();
  });

  test('in the woods: no speeding, flying or walking into trees, campus games stay on campus, and fast travel always works', async () => {
    const a = await join('Deepa', 'woods-b');
    await a.enter();
    await a.go(TO_WOODS.x + 3, TO_WOODS.z);
    const honest = a.at.seq;
    await sleep(100);
    assert.ok(!a.log.some((m) => m.t === 'correct' && m.seq > honest), 'an honest walk was corrected');
    const { x, y, z } = a.at;
    a.send({ t: 'move', seq: a.at.seq, x, y: y + 9, z, yaw: 0, anim: 0 });
    await a.moved(() => true);
    a.send({ t: 'move', seq: a.at.seq, x: x + 12, y: woodsHeight(x + 12, z), z, yaw: 0, anim: 2 });
    await a.moved(() => true);
    a.send({ t: 'move', seq: a.at.seq, x: 0, y: 0, z: 0, yaw: 0, anim: 2 }); // straight back to campus
    assert.ok(inWoods((await a.moved(() => true)).x));
    a.send({ t: 'rush:start' });
    a.send({ t: 'ride', on: true });
    a.send({ t: 'futsal:join' });
    a.send({ t: 'race' });
    await sleep(150);
    assert.ok(!a.log.some((m) => m.t === 'rush' || (m.t === 'ride' && m.on) || (m.t === 'race' && m.race.racers.length > 0)));
    a.send({ t: 'teleport', zoneId: 'main-gate' });
    assert.ok(!inWoods((await a.moved(() => true)).x));
    a.ws.close();
  });

  test('a dropped connection in the woods comes back to the same spot, once', async () => {
    const token = 'ab'.repeat(16), a = await join('Esha', 'woods-c', token), keep = await join('Keeps the room', 'woods-c');
    await a.enter();
    await a.go(TO_WOODS.x + 4, TO_WOODS.z);
    await sleep(80);
    a.ws.close();
    await keep.wait('left', (m) => m.id === a.id);
    const again = await join('Esha', 'woods-c', token);
    assert.ok(Math.hypot(again.at.x - a.at.x, again.at.z - a.at.z) < 0.05 && again.welcome.players.find((p) => p.id === again.id)!.woods);
    again.send({ t: 'teleport', zoneId: 'main-gate' });
    await again.moved(() => true);
    again.ws.close();
    await keep.wait('left', (m) => m.id === again.id);
    const third = await join('Esha', 'woods-c', token);
    assert.ok(!inWoods(third.at.x));
    third.ws.close();
    keep.ws.close();
  });

  test('whoever the Watcher reaches wakes at the Back Gate with everything they had; calm players and the campus notice nothing', async () => {
    const [a, b, c] = await Promise.all([join('Falguni', 'woods-d'), join('Gopal', 'woods-d'), join('Hari', 'woods-d')]);
    await Promise.all([a.enter(), b.enter()]);
    a.send({ t: 'calm', on: false });
    a.send({ t: 'gaze', yaw: Math.PI / 2 });
    await a.wait('wild');
    // Put them at a quiet corner of the path, with the Watcher already behind the one who asked to be scared.
    const room = server.rooms.get('woods-d')!, [x, z] = LOOP[250]!, spot = { x, y: woodsHeight(x, z), z };
    for (const p of [a, b]) { Object.assign(room.players.get(p.id)!, spot); Object.assign(p.at, spot); }
    await sleep(120);
    a.log.length = b.log.length = c.log.length = 0;
    room.fear.watcher = { x: x - 3, z, yaw: 0, target: a.id, close: true, until: Infinity, seen: false };
    await a.wait('woken');
    const back = await a.moved((m) => !inWoods(m.x));
    assert.ok(Math.hypot(back.x - TO_CAMPUS.x, back.z - TO_CAMPUS.z) < 0.1, 'not at the gate');
    await b.wait('place', (m) => m.id === a.id && !m.woods);
    await b.wait('wild');
    for (const p of [b, c]) assert.ok(!p.log.some((m) => m.t === 'scare' || m.t === 'hush' || m.t === 'woken' || (m.t === 'wild' && m.watcher)), 'heard of a scare');
    assert.ok(!c.log.some((m) => m.t === 'wild'), 'the campus heard about the animals');
    // They can walk, and go in again.
    await a.go(TO_CAMPUS.x + Math.sin(BACK_GATE.yaw) * 3, TO_CAMPUS.z + Math.cos(BACK_GATE.yaw) * 3);
    await a.enter();
    for (const p of [a, b, c]) p.ws.close();
  });

  test('someone who drops out while being carried to the gate still comes back on campus or in the woods, and can leave', async () => {
    const token = 'cd'.repeat(16), a = await join('Ila', 'woods-e', token), keep = await join('Keeps the room', 'woods-e');
    await a.enter();
    a.send({ t: 'calm', on: false });
    await sleep(80);
    server.rooms.get('woods-e')!.fear.watcher = { x: a.at.x - 2, z: a.at.z, yaw: 0, target: a.id, close: true, until: Infinity, seen: false };
    await a.wait('woken');
    a.ws.close();
    await keep.wait('left', (m) => m.id === a.id);
    const again = await join('Ila', 'woods-e', token);
    again.send({ t: 'teleport', zoneId: 'back-gate' });
    assert.ok(!inWoods((await again.moved(() => true)).x));
    for (const p of [again, keep]) p.ws.close();
  });
});
