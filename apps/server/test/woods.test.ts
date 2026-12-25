import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { ClientMessage, ServerMessage } from '@iter/shared';
import { BACK_GATE, SPRINT_SPEED, TO_CAMPUS, TO_WOODS, TRAVEL, WOODS_SPRINT, atCrossing, inWoods, woodsHeight } from '@iter/shared';
import { WebSocket } from 'ws';
import { startServer } from '../src/index.ts';

let server: Awaited<ReturnType<typeof startServer>>;
before(async () => { server = await startServer({ port: 0 }); });
after(() => server.close());

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function join(name: string, room: string, token?: string) {
  const ws = new WebSocket(`ws://localhost:${server.port}/ws`), log: ServerMessage[] = [];
  ws.on('message', (d) => log.push(JSON.parse(d.toString()) as ServerMessage));
  await new Promise((r) => ws.once('open', r));
  const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
  async function wait<T extends ServerMessage['t']>(t: T, ok: (m: Of<T>) => boolean = () => true): Promise<Of<T>> {
    for (let i = 0; i < 300; i++) {
      const hit = log.find((m): m is Of<T> => m.t === t && ok(m as Of<T>));
      if (hit) return hit;
      await sleep(10);
    }
    throw new Error(`${name} never received ${t}`);
  }
  send({ t: 'join', name, badge: "CSE '27", hostel: 'BH-1', color: '#e4572e', room, ...(token && { token }) });
  const welcome = await wait('welcome'), info = welcome.players.find((p) => p.id === welcome.id)!;
  const at = { x: info.x, y: info.y, z: info.z, seq: 0 };
  /** Walks in a straight line at an honest speed. */
  const go = async (x: number, z: number) => {
    const speed = inWoods(at.x) ? WOODS_SPRINT : SPRINT_SPEED;
    while (Math.hypot(x - at.x, z - at.z) > 0.05) {
      const d = Math.hypot(x - at.x, z - at.z), k = Math.min(1, (speed * 0.05) / d);
      Object.assign(at, { x: at.x + (x - at.x) * k, z: at.z + (z - at.z) * k });
      at.y = inWoods(at.x) ? woodsHeight(at.x, at.z) : 0;
      send({ t: 'move', ...at, yaw: 0, anim: 2 });
      if (atCrossing(at.x, at.z)) return;
      await sleep(50);
    }
  };
  const moved = async (ok: (m: Of<'correct'>) => boolean) => { const c = await wait('correct', (m) => m.seq > at.seq && ok(m)); Object.assign(at, { x: c.x, y: c.y, z: c.z, seq: c.seq }); return c; };
  /** Fast travel to the stop nearest the Back Gate, then through the open leaf. */
  const enter = async () => {
    send({ t: 'teleport', zoneId: 'cafeteria' });
    await moved(() => true);
    const stop = TRAVEL.find((z) => z.id === 'cafeteria')!; // arrivals are spread out, so start from the same spot every time
    await go(stop.x, stop.z);
    await go(TO_CAMPUS.x, TO_CAMPUS.z);
    await go(TO_CAMPUS.x - Math.sin(BACK_GATE.yaw) * 5, TO_CAMPUS.z - Math.cos(BACK_GATE.yaw) * 5);
    return moved((m) => inWoods(m.x));
  };
  return { ws, log, send, wait, at, go, moved, enter, id: welcome.id, welcome };
}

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
});
