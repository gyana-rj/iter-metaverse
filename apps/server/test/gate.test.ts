import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BARRIER, CHECK_MS, LET_IN_MS, START, YARD, inYard } from '@iter/shared';
import { GateCheck, type Arrival } from '../src/gate.ts';
import { startServer } from '../src/index.ts';
import { Profiles } from '../src/profiles.ts';
import { player, sleep } from './player.ts';

const file = () => join(mkdtempSync(join(tmpdir(), 'iter-gate-')), 'p.json'), token = (n: number) => n.toString(16).padStart(32, '0');

test('everyone has their own check, and whoever is stuck gets in after 20 seconds', () => {
  const gate = new GateCheck(), people = new Map<number, Arrival>(), add = (id: number, over: Partial<Arrival> = {}) => { const p = { id, ...BARRIER, busy: false, ...over }; people.set(id, p); return p; };
  for (let i = 0; i < 20; i++) assert.ok(gate.show(add(i), { card: 'college' }, 0));
  assert.ok(!gate.show(people.get(3)!, { card: 'visitor' }, 100), 'one check at a time');
  assert.ok(!gate.show(add(50, { z: BARRIER.z - 12 }), { card: 'college' }, 0), 'too far away');
  assert.deepEqual(gate.tick(CHECK_MS - 1, people), []);
  people.delete(7); // left while being checked
  const go = gate.tick(CHECK_MS, people);
  assert.equal(go.length, 19);
  for (const { id, pass } of go) people.get(id)!.pass = pass;
  add(60);
  add(61, { busy: true }); // choosing a card
  assert.deepEqual(gate.tick(10_000, people), []);
  assert.deepEqual(gate.tick(10_000 + LET_IN_MS - 1, people), []);
  assert.deepEqual(gate.tick(10_000 + LET_IN_MS, people).map((g) => g.id), [60]);
});

test('a card lasts until midnight in India, also over a restart, and damage in the file is ignored', () => {
  const f = file(), p = new Profiles(f), night = Date.UTC(2099, 0, 5, 18, 29, 59); // 23:59:59 in India
  p.letIn('a', { card: 'visitor', reason: 'tour' }, night);
  assert.deepEqual(p.passOf('a', night), { card: 'visitor', reason: 'tour' });
  assert.equal(p.passOf('a', night + 1000), undefined);
  p.letIn('old', { card: 'college' }, 0);
  p.flush();
  const data = JSON.parse(readFileSync(f, 'utf8'));
  assert.deepEqual(Object.keys(data.passes), ['a'], 'yesterday is not kept');
  data.passes.bad = { card: 'king', day: 1 };
  writeFileSync(f, JSON.stringify(data));
  const again = new Profiles(f);
  assert.deepEqual(again.passOf('a', night), { card: 'visitor', reason: 'tour' });
  assert.equal(again.passOf('bad', 0), undefined);
});

test('without a card every way in is refused; with one, everything opens and stays open after a restart', async () => {
  const f = file();
  let s = await startServer({ port: 0, profilesFile: f });
  try {
    const p = await player(s.port, 'Asha', 'campus', token(1)), here = () => s.rooms.get('campus')!.players.get(p.id)!;
    assert.equal(here().pass, undefined);
    await p.go(YARD.east - 1, -103); // up to the closed road in the east
    for (const [x, z] of [[YARD.east - 1, -100.5], [YARD.east + 0.5, -103]] as const) {
      const from = [here().x, here().z];
      p.send({ t: 'move', ...p.at, x, z, yaw: 0, anim: 1 });
      await p.moved(() => true);
      assert.deepEqual([here().x, here().z], from);
    }
    await p.go(-23.5, YARD.north - 0.2);
    p.send({ t: 'move', ...p.at, z: YARD.north + 0.3, y: 1.2, yaw: 0, anim: 3 }); // a jump over the boom
    await p.moved(() => true);
    const refusals = () => p.log.filter((m) => m.t === 'error' && m.code === 'gate').length;
    for (const m of [{ t: 'futsal:join' }, { t: 'race' }, { t: 'rush:start' }, { t: 'teleport', zoneId: 'futsal' }, { t: 'teleport', zoneId: 'back-gate' }] as const) { const n = refusals(); p.send(m); for (let i = 0; i < 100 && refusals() === n; i++) await sleep(10); assert.equal(refusals(), n + 1, m.t); }
    p.send({ t: 'ride', on: true });
    p.send({ t: 'card' });
    await sleep(100);
    assert.ok(inYard(here().x, here().z) && !here().riding);
    assert.ok(!p.log.some((m) => m.t === 'gate' || m.t === 'ride'));
    p.send({ t: 'gate', card: 'visitor' });
    const at = Date.now(), seen = await p.wait('gate', (m) => m.e === 'check');
    assert.deepEqual(seen.pass, { card: 'visitor', reason: 'other' });
    await p.wait('gate', (m) => m.e === 'in');
    assert.ok(Date.now() - at < CHECK_MS + 400);
    await p.go(START.x, START.z);
    await sleep(100);
    assert.ok(Math.hypot(here().x - START.x, here().z - START.z) < 0.2, 'walked in through the gate');
    p.send({ t: 'teleport', zoneId: 'futsal' });
    await p.moved((m) => m.x > 30);
    const again = await player(s.port, 'Asha', 'other-room', token(1));
    assert.ok(again.welcome.players[0]!.pass, 'never asked twice a day, in any room');
    const other = await player(s.port, 'Bibhu', 'campus', token(2));
    assert.ok(other.welcome.players.some((o) => o.name === 'Asha' && o.pass) && !other.welcome.players.find((o) => o.id === other.id)!.pass);
  } finally { s.close(); }
  s = await startServer({ port: 0, profilesFile: f });
  try {
    const p = await player(s.port, 'Asha', 'campus', token(1));
    assert.deepEqual(p.welcome.players[0]!.pass, { card: 'visitor', reason: 'other' });
  } finally { s.close(); }
});

test('twenty people arriving together are all inside within seconds', async () => {
  const s = await startServer({ port: 0 });
  try {
    const all = await Promise.all(Array.from({ length: 20 }, (_, i) => player(s.port, `P${i}`, 'campus', token(100 + i)))), from = Date.now();
    await Promise.all(all.map(async (p, i) => {
      await p.go(-23.5 + (i % 5 - 2) * 0.4, YARD.north - 1);
      p.send(i % 2 ? { t: 'gate', card: 'college' } : { t: 'gate', card: 'visitor', reason: 'tour' });
      await p.wait('gate', (m) => m.e === 'in' && m.id === p.id);
      await p.go(-23.5, -97);
    }));
    await sleep(100);
    const here = [...s.rooms.get('campus')!.players.values()];
    assert.ok(here.length === 20 && here.every((p) => p.z > YARD.north + 4), 'every one of them');
    assert.ok(Date.now() - from < 10_000, `${Date.now() - from} ms`);
  } finally { s.close(); }
});
