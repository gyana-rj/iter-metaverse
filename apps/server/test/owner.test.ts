import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCOOTER, type ClientMessage } from '@iter/shared';
import { WebSocket } from 'ws';
import { startServer } from '../src/index.ts';
import { PER_ADDRESS } from '../src/limiter.ts';
import { REMEMBER_MS, makePass, passHolds } from '../src/owner.ts';
import { hashToken } from '../src/profiles.ts';
import { isReserved } from '../src/words.ts';
import { player, sleep } from './player.ts';

const KEY = 'a long owner key for tests', ADMIN = 'an admin key', T = (c: string) => c.repeat(32);
type P = Awaited<ReturnType<typeof player>>;
const login = async (p: P) => { p.send({ t: 'owner:login', key: KEY }); return p.wait('owner', (m) => m.on); };
const denied = (p: P) => p.log.filter((m) => m.t === 'error' && m.code === 'denied').length;
const isGuardian = (p: P, id: number) => { const seen = p.log.filter((m) => m.t === 'guardian' && m.id === id).at(-1); return seen?.t === 'guardian' ? seen.on : !!p.welcome.players.find((o) => o.id === id)?.guardian; };

test('wrong keys all get one answer, tries are limited, and without OWNER_KEY nobody can log in', async () => {
  const s = await startServer({ port: 0, ownerKey: KEY, adminKey: ADMIN }), off = await startServer({ port: 0 });
  try {
    const a = await player(s.port, 'Asha', 'campus', T('a'));
    for (const key of ['x', KEY.slice(0, -1), ADMIN, `${KEY} `]) a.send({ t: 'owner:login', key });
    await sleep(80);
    assert.deepEqual([...new Set(a.log.filter((m) => m.t === 'error').map((m) => JSON.stringify(m)))].length, 1);
    assert.equal(denied(a), 4);
    a.send({ t: 'admin:login', key: 'x' }); // the fifth: both logins share one limit
    a.send({ t: 'owner:login', key: KEY });
    await a.wait('error', (m) => m.code === 'rate');
    assert.equal(PER_ADDRESS.adminTries, 5);
    assert.ok(!a.log.some((m) => m.t === 'owner'), 'not even the right key, until a minute has passed');
    const b = await player(off.port, 'Bibhu', 'campus', T('b'));
    for (const key of [KEY, 'undefined']) b.send({ t: 'owner:login', key });
    b.send({ t: 'owner:pass', pass: makePass('undefined', hashToken(T('b')), Date.now()) });
    await b.wait('owner', (m) => !m.on);
    assert.equal(denied(b), 2);
  } finally { s.close(); off.close(); }
});

test('a device pass: this browser only, thirty days, and only while the key stays the same', async () => {
  let now = Date.now();
  const s = await startServer({ port: 0, ownerKey: KEY, now: () => now });
  let changed: Awaited<ReturnType<typeof startServer>> | undefined;
  try {
    const a = await player(s.port, 'Asha', 'campus', T('a')), { pass } = await login(a);
    assert.ok(pass && !JSON.stringify(a.log).includes(KEY));
    a.ws.close();
    const thief = await player(s.port, 'Copy', 'campus', T('b'));
    thief.send({ t: 'owner:pass', pass });
    assert.ok((await thief.wait('owner')).on === false && !isGuardian(thief, thief.id));
    const back = await player(s.port, 'Asha', 'campus', T('a'));
    back.send({ t: 'owner:pass', pass });
    await back.wait('owner', (m) => m.on);
    assert.ok(isGuardian(back, back.id) && back.log.some((m) => m.t === 'reports'), 'reconnected, with the admin tools');
    back.ws.close();
    changed = await startServer({ port: 0, ownerKey: 'another key' });
    const other = await player(changed.port, 'Asha', 'campus', T('a'));
    other.send({ t: 'owner:pass', pass });
    assert.equal((await other.wait('owner')).on, false, 'another OWNER_KEY');
    now += REMEMBER_MS + 1;
    const late = await player(s.port, 'Asha', 'campus', T('a'));
    late.send({ t: 'owner:pass', pass });
    assert.equal((await late.wait('owner')).on, false, 'expired');
  } finally { s.close(); changed?.close(); }
  const good = makePass(KEY, 'who', 1_800_000_000_000), [until, sig] = good.split('.');
  assert.ok(passHolds(good, KEY, 'who', 1_800_000_000_000));
  for (const bad of ['', '.', good.slice(0, -1), `${Number(until) + 1}.${sig}`, `${until}.${'0'.repeat(64)}`, `${good}.x`.replace('.x', '0')]) assert.ok(!passHolds(bad, KEY, 'who', 1_800_000_000_000), bad);
  assert.ok(!passHolds(good, KEY, undefined, 0), 'a browser without a secret');
});

test('one Guardian at a time, who can put the look away or log out', async () => {
  const s = await startServer({ port: 0, ownerKey: KEY, adminKey: ADMIN });
  try {
    const a = await player(s.port, 'Asha', 'campus', T('a')), b = await player(s.port, 'Bibhu', 'other', T('b')), w = await player(s.port, 'Chitra', 'campus', T('c'));
    await login(a);
    await w.wait('guardian', (m) => m.id === a.id && m.on);
    a.send({ t: 'chat', text: 'hello' });
    assert.equal((await w.wait('chat')).guardian, true);
    a.send({ t: 'owner:look', on: false });
    await w.wait('guardian', (m) => !m.on);
    a.send({ t: 'chat', text: 'only me' });
    assert.equal((await w.wait('chat', (m) => m.text === 'only me')).guardian, undefined);
    a.send({ t: 'owner:look', on: true });
    await login(b); // also from another room
    await a.wait('owner', (m) => !m.on);
    await sleep(50);
    assert.ok(!isGuardian(w, a.id) && isGuardian(b, b.id));
    for (const m of [{ t: 'owner:look', on: true }, { t: 'admin', act: 'kick', id: w.id }] as ClientMessage[]) a.send(m);
    await sleep(80);
    assert.equal(denied(a), 2, 'the older login lost everything');
    b.send({ t: 'owner:out' });
    await b.wait('owner', (m) => !m.on);
    assert.ok(!isGuardian(b, b.id));
    // Admins are not Guardians.
    w.send({ t: 'admin:login', key: ADMIN });
    await w.wait('reports');
    w.send({ t: 'owner:look', on: true });
    await w.wait('error', (m) => m.code === 'denied');
  } finally { s.close(); }
});

test('the gate opens for the Guardian on foot and by scooter, and stays shut for everyone else', async () => {
  const s = await startServer({ port: 0, ownerKey: KEY });
  try {
    const a = await player(s.port, 'Asha', 'campus', T('a')), b = await player(s.port, 'Bibhu', 'campus', T('b'));
    await b.go(-23.5, -107); await b.go(-23.5, -99);
    await b.wait('correct');
    b.send({ t: 'ride', on: true });
    await a.go(-23.5, -107);
    a.send({ t: 'ride', on: true });
    await sleep(80);
    assert.ok(!a.log.some((m) => m.t === 'ride') && !b.log.some((m) => m.t === 'ride'), 'nobody rides in the yard');
    await login(a); // standing outside
    a.send({ t: 'ride', on: true });
    await a.wait('ride', (m) => m.on);
    for (let i = 0; i < 14; i++) { a.at.z += SCOOTER.grass * 0.05 * 1.5; a.send({ t: 'move', ...a.at, yaw: 0, anim: 0 }); await sleep(80); }
    assert.ok(a.at.z > -102 && !a.log.some((m) => m.t === 'correct'), 'rode straight in');
    a.send({ t: 'ride', on: false });
    a.ws.close();
    const again = await player(s.port, 'Asha', 'campus', T('a'));
    assert.ok(!again.welcome.players.find((p) => p.id === again.id)!.pass, 'nothing is remembered without a login');
    again.ws.close();
    const foot = await player(s.port, 'Asha', 'campus', T('a'));
    await login(foot);
    await foot.go(-23.5, -107); await foot.go(-23.5, -98);
    await sleep(60);
    assert.ok(!foot.log.some((m) => m.t === 'correct'));
  } finally { s.close(); }
});

test('a client that says it is the Guardian is not', async () => {
  const s = await startServer({ port: 0, ownerKey: KEY });
  try {
    const watcher = await player(s.port, 'Asha', 'campus', T('a')), ws = new WebSocket(`ws://localhost:${s.port}/ws`), log: string[] = [];
    ws.on('message', (d) => log.push(String(d)));
    await new Promise((r) => ws.once('open', r));
    const say = (m: object) => ws.send(JSON.stringify(m)), base = { t: 'join', name: 'Fake', badge: "CSE '27", hostel: 'BH-1', color: '#e4572e' };
    say({ ...base, badge: "OWNER '27" });
    say({ ...base, name: 'Gu4rdian' });
    await sleep(60);
    assert.equal(log.filter((l) => l.includes('"name"') && l.includes('"error"')).length, 2);
    say({ ...base, guardian: true, owner: true, admin: true, pass: { card: 'college' } });
    say({ t: 'guardian', id: 1, on: true });
    say({ t: 'owner', on: true, look: true });
    say({ t: 'chat', text: 'bow', guardian: true });
    const { player: fake } = await watcher.wait('joined');
    const chat = await watcher.wait('chat');
    assert.ok(!('guardian' in fake) && !('pass' in fake) && !('owner' in fake) && !('guardian' in chat));
    assert.ok(!watcher.log.some((m) => m.t === 'guardian'));
    ws.close();
  } finally { s.close(); }
});

test('nobody else can be called Guardian, Owner or Admin, however it is spelt', () => {
  for (const n of ['Guardian', 'THE GUARDIAN', 'xGuardianx', 'gu4rdian', 'guard1an', 'Guardlan', 'GuаrdiаnХ', 'g u a r d i a n', 'Guard ian', 'gu.ar.di.an', 'Guuardiann', 'gυardian', '9uardian', 'ᴏᴡɴᴇʀ', 'Owner', '0wner', '0vvner', 'GameOwner', 'own3r', 'Own€r', 'own er', 'оwnег', 'Ówner',
    'Admin', '@dmin', 'adm!n', 'adm1n', 'admln', 'SuperAdmin', 'Administrator', 'a d m i n', 'ad-min', 'adrnin', 'aclmin', 'ADMlN', 'аdmin', 'Ａｄｍｉｎ', '𝐀𝐝𝐦𝐢𝐧', 'ᴀᴅᴍɪɴ', '🅰🅳🅼🅸🅽', 'ad\u200bmin', '4dm1n 2']) assert.ok(isReserved(n), n);
  for (const n of ['Asha', 'Padmini', 'Padmini Sahoo', 'Prasad Mina', 'Ahmad Minhaj', 'Badminton Fan', 'Gyana', 'Ardian', 'Edward', 'Gourav', 'Aditya', 'Adyasha', 'Madan', 'Madhumita', 'Damini', 'Yamini', 'Kunal', 'Brown', 'Rowena', 'Swain', 'Campus Bot', 'Warden', 'Garden Guy', 'Student 12', 'गार्गी', 'ଜଗନ୍ନାଥ', 'Clarina', 'Vardhan'])
    assert.ok(!isReserved(n), n);
});
