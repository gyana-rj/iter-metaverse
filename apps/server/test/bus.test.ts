import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BUS, BUS_EDGE, BUS_STOP, busAt, busPath, busPose, driveTime, driven, fromBus, inWay, isBlocked, parkedPose, SPRINT_SPEED, studentSeats, toBus, type ServerMessage } from '@iter/shared';
import { Buses, WAIT_MS, type Walker } from '../src/bus.ts';
import { startServer } from '../src/index.ts';
import { player, sleep } from './player.ts';

const FRIDAY = 20_812, at = (h: number, m: number, s = 0) => busAt(FRIDAY, h * 60 + m) + s * 1000;
/** Runs the buses from a time on, 20 times a second, with people who go where they are led. */
function run(from: number, seconds: number, people: Walker[] = [], buses = new Buses(), each: (now: number, e: ReturnType<Buses['tick']>) => void = () => {}) {
  for (let ms = 0; ms <= seconds * 1000; ms += 50) {
    const events = buses.tick(ms, { now: from + ms, speed: 1 }, people);
    for (const e of events) if (e.e === 'led') Object.assign(people.find((p) => p.id === e.id)!, { x: e.x, z: e.z });
    each(ms, events);
  }
  return buses;
}

test('the buses keep the timetable, and a server that starts in the middle has them in the same place', () => {
  const buses = run(at(18, 49, 50), 70), [leg, t] = buses.rows()[0]!, fresh = new Buses();
  fresh.tick(0, { now: at(18, 51), speed: 1 }, []);
  assert.equal(leg, 'out');
  assert.ok(Math.abs(t - 60) < 0.2 && Math.abs(fresh.rows()[0]![1] - 60) < 0.01, `${t}`);
  const late = new Buses();
  late.tick(0, { now: at(18, 53), speed: 1 }, []);
  assert.deepEqual(late.rows().map((r) => r[0]), ['gone', 'parked']);
  assert.deepEqual(run(at(18, 56, 50), 185).rows().map((r) => r[0]), ['gone', 'gone'], 'both are gone by seven');
  assert.deepEqual(run(at(7, 59, 55), 275).rows().map((r) => r[0]), ['parked', 'parked'], 'and back in the morning');
});

test('a bus stops for whoever stands in front, sounds the horn, and leads them aside after eight seconds', () => {
  const path = busPath(0, 'out');
  // All along the way, also in the gate and beside walls.
  for (let s = 12; s < path.length - 95; s += 23) {
    const q = fromBus(busPose(path, s), BUS.nose + 0.4, s % 2 ? 0.7 : -0.6), who: Walker = { id: 1, ...q, y: 0 };
    if (isBlocked(q.x, q.z, 0) || q.z < BUS_EDGE) continue;
    let horns = 0, ledAt = 0, was = { ...who };
    const buses = new Buses(), start = Math.max(0, s - 25);
    let t0 = 0; while (driven(path, t0).s < start) t0 += 0.1;
    run(at(18, 50, t0), 45, [who], buses, (now, events) => {
      horns += events.filter((e) => e.e === 'horn').length;
      const [leg, t] = buses.rows()[0]!;
      if (leg === 'out') { const { ahead, left } = toBus(busPose(path, driven(path, t).s), who.x, who.z); assert.ok(Math.abs(left) > BUS.half + 0.1 || ahead > BUS.nose + 0.1 || ahead < -BUS.tail, `never touched, at ${s} m`); }
      if (events.some((e) => e.e === 'led')) {
        ledAt ||= now;
        assert.ok(Math.hypot(who.x - was.x, who.z - was.z) < 0.2, 'gently');
        assert.ok(!isBlocked(who.x, who.z, 0, 0.25), 'never into a wall');
      }
      was = { ...who };
    });
    assert.ok(horns >= 2 && ledAt >= WAIT_MS, `${horns} horns, led at ${ledAt} at ${s} m`);
    assert.ok(!inWay(path, driven(path, buses.rows()[0]![1]).s, 3, who.x, who.z) && !isBlocked(who.x, who.z, 0), `free again at ${s} m`);
  }
});

test('nobody is trapped under a bus that comes home', () => {
  const p = parkedPose(0), who: Walker = { id: 1, x: p.x, y: 0, z: p.z };
  run(at(8, 1, 30), driveTime(busPath(0, 'in')) + 45, [who]);
  const { ahead, left } = toBus(p, who.x, who.z);
  assert.ok(Math.abs(left) > BUS.half + 0.3 || Math.abs(ahead) > BUS.nose, `${ahead} ${left}`);
});

test('someone who steps out right in front at full speed is never driven into', () => {
  const path = busPath(0, 'out');
  for (const gap of [0.4, 1, 1.7, 1.9, 3]) {
    const who: Walker = { id: 1, x: 999, y: 0, z: 999 }, buses = new Buses();
    let out = false;
    run(at(18, 50), 60, [who], buses, () => {
      const [leg, t] = buses.rows()[0]!, { s, v } = leg === 'out' ? driven(path, t) : { s: 0, v: 0 }, pose = busPose(path, s);
      if (!out && s > 150) { out = true; assert.ok(v > 5); Object.assign(who, fromBus(pose, BUS.nose + gap, 0)); }
      const { ahead, left } = toBus(pose, who.x, who.z);
      assert.ok(Math.abs(left) > BUS.half || ahead > BUS.nose || ahead < -BUS.tail, `${gap} m in front`);
    });
  }
});

test('one person who keeps running back in front delays a bus but cannot hold it', () => {
  const path = busPath(0, 'out'), who: Walker = { id: 1, y: 0, ...fromBus(parkedPose(0), BUS.nose + 1.2, 0) }, buses = new Buses();
  run(at(18, 50), 300, [who], buses, (_, events) => {
    if (events.some((e) => e.e === 'led')) return;
    const goal = fromBus(busPose(path, driven(path, buses.rows()[0]![1]).s), BUS.nose + 1.2, 0), d = Math.hypot(goal.x - who.x, goal.z - who.z), k = Math.min(1, (SPRINT_SPEED * 0.05) / Math.max(d, 0.01));
    Object.assign(who, { x: who.x + (goal.x - who.x) * k, z: who.z + (goal.z - who.z) * k });
  });
  assert.ok(driven(path, buses.rows()[0]![1]).s > 80);
});

test('a morning bus that is held up does not lock the two together', () => {
  const path = busPath(1, 'in');
  for (const [hold, where] of [[80, 200], [120, 560], [200, 615]] as const) {
    const who: Walker = { id: 1, x: 999, y: 0, z: 999 }, buses = new Buses();
    let held = 0;
    run(at(7, 59, 55), 600, [who], buses, () => {
      const [leg, t] = buses.rows()[1]!, { s } = leg === 'in' ? driven(path, t) : { s: 0 }, back = s > path.back;
      const stay = s > where && held < hold * 1000;
      if (stay) held += 50;
      Object.assign(who, stay ? fromBus(busPose(path, s), back ? -BUS.tail - 1 : BUS.nose + 1, 0) : { x: 999, z: 999 });
    });
    assert.deepEqual(buses.rows().map((r) => r[0]), ['parked', 'parked'], `${hold} s at ${where} m`);
  }
});

test('seats: one each, at the open door, and off only while the bus stands', () => {
  const buses = run(at(18, 39), 1), door = fromBus(parkedPose(0), BUS.doorAt, 1.8), a = { id: 1, ...door, y: 0 }, b = { id: 2, ...door, y: 0 }, taken = studentSeats(FRIDAY, 0), [one, two] = Array.from({ length: 28 }, (_, n) => n).filter((n) => !taken.includes(n)) as [number, number];
  assert.match(buses.sit(a, 0, one, at(18, 39, 1))!, /closed/);
  assert.match(buses.sit(a, 0, taken[0]!, at(18, 41))!, /Somebody/);
  assert.match(buses.sit({ ...a, x: a.x + 9 }, 0, one, at(18, 41))!, /closed/);
  assert.equal(buses.sit(a, 0, one, at(18, 41)), undefined);
  assert.match(buses.sit(b, 0, one, at(18, 41))!, /Somebody/);
  assert.equal(buses.sit(a, 0, two, at(18, 41)), undefined, 'they may move');
  assert.equal(buses.sit(b, 0, one, at(18, 41)), undefined);
  const spot = buses.off(1)!;
  assert.ok(!isBlocked(spot.x, spot.z, 0));
  let edge: number[] = [];
  run(at(18, 49, 58), 130, [], buses, (ms, events) => { if (ms === 20_000) assert.equal(buses.off(1), undefined, 'it drives'); for (const e of events) if (e.e === 'edge') edge = e.ids; });
  assert.deepEqual(edge.sort(), [1, 2]);
});

test('two players and a bus: ride, drop out, come back, restart, and the Main Gate at the end', { timeout: 40_000 }, async (t) => {
  let shift = at(18, 48) - Date.now();
  const now = () => Date.now() + shift, file = join(mkdtempSync(join(tmpdir(), 'bus-')), 'profiles.json'), start = () => startServer({ port: 0, now, profilesFile: file });
  let server = await start();
  t.after(() => server.close());
  // The passes are kept by the real day, and so is the token's purse.
  const token = 'ab'.repeat(16), seat = Array.from({ length: 28 }, (_, n) => n).find((n) => !studentSeats(FRIDAY, 0).includes(n))!, last = <T extends ServerMessage['t']>(log: ServerMessage[], t: T) => log.findLast((m) => m.t === t) as Extract<ServerMessage, { t: T }>;
  const enter = async (name: string, tk?: string) => {
    const p = await player(server.port, name, 'campus', tk);
    if (!last(p.log, 'welcome').players.find((o) => o.name === name)!.pass) { await p.go(-23.5, -106); p.send({ t: 'gate', card: 'college' }); await p.wait('gate', (m) => m.e === 'in'); }
    return p;
  };
  let a = await enter('Asha', token);
  const b = await enter('Biju', 'cd'.repeat(16)), id = () => last(a.log, 'welcome').id;
  for (const p of [a, b]) { p.send({ t: 'teleport', zoneId: BUS_STOP }); await p.moved(() => true); }
  const door = fromBus(parkedPose(0), BUS.doorAt, 1.9);
  await a.go(door.x, door.z);
  a.send({ t: 'bus', act: 'sit', bus: 0, seat });
  assert.deepEqual((await b.wait('seats', (m) => m.rows.length > 0)).rows, [[id(), 0, seat]]);
  a.send({ t: 'move', x: 0, y: 0, z: 0, yaw: 0, anim: 1, seq: a.at.seq }); // nobody walks out through the wall

  // Biju is being led out of the way, and travels off: that is the end of it.
  const nose = fromBus(parkedPose(0), BUS.nose + 1, 0);
  await b.go(nose.x, nose.z);
  shift = at(18, 49, 59) - Date.now();
  const before = b.log.length;
  for (let i = 0; i < 260 && !b.log.slice(before).some((m) => m.t === 'correct'); i++) await sleep(50);
  assert.ok(b.log.slice(before).some((m) => m.t === 'correct'), 'led aside');
  b.send({ t: 'teleport', zoneId: 'main-gate' });
  await b.moved((m) => m.z < -100);
  const there = b.log.length;
  await sleep(500);
  assert.equal(b.log.slice(there).filter((m) => m.t === 'correct').length, 0, 'left alone at the Main Gate');

  shift = at(18, 50, 30) - Date.now(); // under way
  await b.wait('bus', (m) => m.rows[0]![0] === 'out' && m.rows[0]![1] > 29);
  a.send({ t: 'bus', act: 'off' });
  assert.match((await a.wait('info', (m) => /get off/.test(m.message))).message, /when the bus stops/);
  a.send({ t: 'chat', text: 'Bye campus!' });
  await b.wait('chat', (m) => m.text === 'Bye campus!');
  b.send({ t: 'race' }); // far from the start line, so nothing; the pause itself is in the next lines
  a.ws.close();
  await b.wait('left');
  a = await enter('Asha', token);
  assert.deepEqual((await a.wait('seats', (m) => m.rows.length > 0)).rows, [[id(), 0, seat]], 'back in the same seat');

  server.close();
  server = await start();
  a = await enter('Asha', token);
  assert.deepEqual((await a.wait('seats', (m) => m.rows.length > 0)).rows, [[id(), 0, seat]], 'and after a restart');
  const row = (await a.wait('bus', (m) => m.rows[0]?.[0] === 'out')).rows[0]!;
  assert.ok(Math.abs(row[1] - (now() - at(18, 50)) / 1000) < 1.5, 'where the timetable has it');

  const c = await enter('Chitra', 'ef'.repeat(16));
  c.send({ t: 'teleport', zoneId: 'race-start' });
  await c.moved(() => true);
  c.send({ t: 'race' });
  await c.wait('info', (m) => /group races wait/.test(m.message));

  shift = at(18, 51, 49) - Date.now(); // almost off the map
  await sleep(1200);
  shift = at(18, 51, 30) - Date.now(); // a clock set back moves the bus, and nobody falls out
  await sleep(200);
  assert.equal(last(a.log, 'seats').rows.length, 1);
  shift = at(18, 51, 46) - Date.now();
  await a.wait('edge');
  const home = await a.moved((m) => Math.hypot(m.x + 23.5, m.z + 116.5) < 4);
  assert.ok(home && last(a.log, 'seats').rows.length === 0);
  a.send({ t: 'teleport', zoneId: 'cafeteria' });
  await a.moved((m) => m.z > -50); // still let in
});
