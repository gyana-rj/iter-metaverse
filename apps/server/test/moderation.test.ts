import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { test } from 'node:test';
import type { ClientMessage, ServerMessage } from '@iter/shared';
import { WebSocket } from 'ws';
import { startServer } from '../src/index.ts';
import { Addresses, PER_ADDRESS, clientAddress } from '../src/limiter.ts';
import { BAN_MS, MAX_REPORTS, Moderation, keyMatches } from '../src/moderation.ts';
import { hashToken } from '../src/profiles.ts';
import { player } from './player.ts';

const KEY = 'correct horse battery staple', temp = () => mkdtempSync(path(tmpdir(), 'iter-mod-'));
type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
const pause = (ms = 60) => new Promise((r) => setTimeout(r, ms));

async function open(port: number, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`, { headers }), log: ServerMessage[] = [];
  ws.on('message', (d) => log.push(JSON.parse(String(d)) as ServerMessage));
  const status = await new Promise<number>((r) => { ws.once('open', () => r(101)); ws.once('unexpected-response', (_, res) => r(res.statusCode!)); ws.once('error', () => {}); });
  return {
    ws, log, status,
    send: (m: ClientMessage) => ws.send(JSON.stringify(m)),
    all: <T extends ServerMessage['t']>(t: T) => log.filter((m): m is Of<T> => m.t === t),
    async wait<T extends ServerMessage['t']>(t: T, ok: (m: Of<T>) => boolean = () => true): Promise<Of<T>> {
      for (let i = 0; i < 200; i++) {
        const hit = log.find((m): m is Of<T> => m.t === t && ok(m as Of<T>));
        if (hit) return hit;
        await pause(10);
      }
      throw new Error(`never received ${t}`);
    },
  };
}
const hello = (name: string, token?: string, room = 'campus'): ClientMessage => ({ t: 'join', name, badge: "CSE '27", hostel: 'BH-1', color: '#e4572e', room, ...(token && { token: token.repeat(32) }) });
async function join(port: number, name: string, token?: string, headers?: Record<string, string>) {
  const c = await open(port, headers);
  c.send(hello(name, token));
  const { id } = await c.wait('welcome');
  return { ...c, id };
}
async function admin(port: number) {
  const c = await join(port, 'Warden', 'f');
  c.send({ t: 'admin:login', key: KEY });
  await c.wait('reports', (m) => m.all);
  return c;
}
const code = (c: { wait: Awaited<ReturnType<typeof open>>['wait'] }, want: string) => c.wait('error', (m) => m.code === want);

test('a normal player cannot use any admin action, and admin is off without a key', async () => {
  const s = await startServer({ openGate: true, port: 0, adminKey: KEY }), off = await startServer({ openGate: true, port: 0 });
  try {
    const a = await join(s.port, 'Asha', 'a'), b = await join(s.port, 'Bibhu', 'b');
    a.send({ t: 'notice', text: 'Lost ID card' });
    const { notices } = await b.wait('notices');
    for (const act of ['delete', 'mute', 'unmute', 'kick', 'ban'] as const) b.send({ t: 'admin', act, id: act === 'delete' ? notices[0]!.id : a.id });
    b.send({ t: 'admin:login', key: 'wrong' });
    b.send({ t: 'admin', act: 'ban', id: a.id });
    await pause();
    assert.equal(b.all('error').filter((m) => m.code === 'denied').length, 7);
    a.send({ t: 'chat', text: 'still here' });
    await b.wait('chat');
    assert.equal(b.all('notices').at(-1)!.notices.length, notices.length);
    assert.ok(!b.all('reports').length);
    const c = await join(off.port, 'Chitra');
    for (const key of ['undefined', KEY]) c.send({ t: 'admin:login', key });
    await pause();
    assert.ok(!c.all('reports').length && c.all('error').length === 2);
  } finally { s.close(); off.close(); }
  assert.ok(!keyMatches('', undefined) && !keyMatches('x', '') && keyMatches('x', 'x') && !keyMatches('x', 'xy'));
});

test('admin key guesses are limited per address, and the key is never sent to anyone', async () => {
  const s = await startServer({ openGate: true, port: 0, adminKey: KEY });
  try {
    const w = await admin(s.port), b = await join(s.port, 'Guesser', 'b');
    for (let i = 0; i < PER_ADDRESS.adminTries; i++) b.send({ t: 'admin:login', key: `guess ${i}` });
    await code(b, 'rate');
    const again = await join(s.port, 'Guesser', 'c');
    again.send({ t: 'admin:login', key: KEY });
    await code(again, 'rate');
    assert.ok(!again.all('reports').length, 'reconnecting does not reset it, even with the right key');
    assert.ok(![w, b, again].some((c) => JSON.stringify(c.log).includes(KEY)));
    assert.ok(!JSON.stringify(b.log).includes('admin'), 'players are not told who the admin is');
  } finally { s.close(); }
});

test('an admin deletes a notice, mutes, unmutes and kicks', async () => {
  const s = await startServer({ openGate: true, port: 0, adminKey: KEY });
  try {
    const w = await admin(s.port), a = await join(s.port, 'Asha', 'a');
    a.send({ t: 'notice', text: 'Buy my notes' });
    const { id } = (await w.wait('notices')).notices[0]!;
    w.send({ t: 'admin', act: 'delete', id });
    await a.wait('notices', (m) => !m.notices.some((n) => n.id === id));
    w.send({ t: 'admin', act: 'mute', id: a.id });
    await w.wait('info', (m) => m.message === 'Muted for everyone');
    a.send({ t: 'chat', text: 'hello' });
    await code(a, 'silenced');
    a.ws.close();
    const back = await join(s.port, 'Asha again', 'a');
    back.send({ t: 'chat', text: 'hello' });
    await code(back, 'silenced');
    assert.ok(!w.all('chat').length, 'rejoining does not lift it');
    w.send({ t: 'admin', act: 'unmute', id: back.id });
    await w.wait('info', (m) => m.message === 'Can chat again');
    back.send({ t: 'chat', text: 'thanks' });
    await w.wait('chat');
    w.send({ t: 'admin', act: 'kick', id: back.id });
    await code(back, 'kicked');
    await w.wait('left', (m) => m.id === back.id);
    await join(s.port, 'Asha', 'a'); // a kick is not a ban
  } finally { s.close(); }
});

test('a ban lasts 24 hours, survives a restart, and stores only the hashed token', async () => {
  const bansFile = path(temp(), 'data/bans.json');
  let s = await startServer({ openGate: true, port: 0, adminKey: KEY, bansFile });
  const w = await admin(s.port), a = await join(s.port, 'Asha', 'a');
  w.send({ t: 'admin', act: 'ban', id: a.id });
  await code(a, 'banned');
  s.close();
  assert.ok(readFileSync(bansFile, 'utf8').includes(hashToken('a'.repeat(32))) && !readFileSync(bansFile, 'utf8').includes('a'.repeat(32)));
  s = await startServer({ openGate: true, port: 0, bansFile });
  try {
    const again = await open(s.port);
    again.send(hello('New name', 'a'));
    await code(again, 'banned');
    again.send(hello('New name', 'a', 'other-room'));
    await pause();
    assert.ok(!again.all('welcome').length);
    await join(s.port, 'Bibhu', 'b');
  } finally { s.close(); }
  const m = new Moderation();
  m.ban('x', 1000);
  assert.deepEqual([1000, 1000 + BAN_MS - 1, 1000 + BAN_MS].map((t) => m.banned('x', t)), [true, true, false]);
});

test('muting someone for yourself is private, and lasts when they rejoin', async () => {
  const s = await startServer({ openGate: true, port: 0 });
  try {
    const a = await join(s.port, 'Asha', 'a'), b = await join(s.port, 'Bibhu', 'b'), c = await join(s.port, 'Chitra', 'c');
    a.send({ t: 'mute', id: b.id, on: true });
    await a.wait('muted', (m) => m.ids.includes(b.id));
    b.send({ t: 'chat', text: 'one' });
    await c.wait('chat');
    b.ws.close();
    const back = await join(s.port, 'Bibhu', 'b');
    await a.wait('muted', (m) => m.ids.includes(back.id));
    back.send({ t: 'chat', text: 'two' });
    await c.wait('chat', (m) => m.text === 'two');
    assert.ok(!a.all('chat').length);
    assert.ok(![...b.all('muted'), ...back.all('muted')].some((m) => m.ids.length), 'the muted person is not told');
    a.send({ t: 'mute', id: back.id, on: false });
    await a.wait('muted', (m) => a.all('muted').indexOf(m) > 1 && !m.ids.length);
    back.send({ t: 'chat', text: 'three' });
    await a.wait('chat', (m) => m.text === 'three');
  } finally { s.close(); }
});

test('reports carry the recent chat, reach only admins, and work after the person has left', async () => {
  const reportsFile = path(temp(), 'reports.json'), s = await startServer({ openGate: true, port: 0, adminKey: KEY, reportsFile });
  try {
    const w = await admin(s.port), a = await join(s.port, 'Asha', 'a'), b = await join(s.port, 'Bibhu', 'b');
    b.send({ t: 'chat', text: 'something nasty' });
    await a.wait('chat');
    b.ws.close();
    await a.wait('left');
    a.send({ t: 'report', id: b.id });
    a.send({ t: 'report', id: a.id });
    await a.wait('info');
    const { reports: [r] } = await w.wait('reports', (m) => !m.all);
    assert.deepEqual([r!.name, r!.by, r!.chat], ['Bibhu', 'Asha', [{ name: 'Bibhu', text: 'something nasty' }]]);
    assert.ok(!JSON.stringify(w.log).includes(hashToken('b'.repeat(32))), 'not even admins see the token hash');
    await pause();
    assert.ok(!a.all('reports').length, 'the reporter gets no list');
    w.send({ t: 'admin', act: 'ban', id: b.id });
    await w.wait('info', (m) => m.message === 'Banned for 24 hours');
    const again = await open(s.port);
    again.send(hello('Bibhu', 'b'));
    await code(again, 'banned');
  } finally { s.close(); }
  const saved = new Moderation(undefined, reportsFile);
  assert.equal(saved.list().length, 1);
  for (let i = 0; i < MAX_REPORTS + 20; i++) saved.file({ id: 1000 + i, at: 0, playerId: 5000 + i, name: 'x', by: 'y', room: 'campus', chat: [] }, `k${i}`, 'z');
  assert.deepEqual([saved.list().length, saved.list()[0]!.id, saved.lastId], [MAX_REPORTS, 1000 + MAX_REPORTS + 19, 5000 + MAX_REPORTS + 19]);
  saved.file({ id: 9000, at: 0, playerId: 1, name: 'x', by: 'y', room: 'campus', chat: [] }, 'k210', 'z');
  assert.equal(saved.list().length, MAX_REPORTS, 'reporting someone twice keeps one report');
});

test('abusive names, chat and notices are refused', async () => {
  const s = await startServer({ openGate: true, port: 0 });
  try {
    const a = await open(s.port), b = await join(s.port, 'Bibhu', 'b');
    a.send(hello('Ch0du'));
    await code(a, 'name');
    a.send(hello('Asha'));
    await a.wait('welcome');
    a.send({ t: 'chat', text: 'g a n d u' });
    a.send({ t: 'notice', text: 'मादरचोद' });
    for (let i = 0; i < 100 && a.all('error').filter((m) => m.code === 'words').length < 2; i++) await pause(20);
    assert.equal(a.all('error').filter((m) => m.code === 'words').length, 2);
    assert.ok(!b.all('chat').length && !b.all('notices').length);
    a.send({ t: 'chat', text: 'sorry' });
    await b.wait('chat');
  } finally { s.close(); }
});

test('sixty connections from one address get in, a flood does not, and closing gives the place back', async () => {
  const s = await startServer({ openGate: true, port: 0 });
  try {
    const sixty = await Promise.all(Array.from({ length: 60 }, () => open(s.port)));
    assert.ok(sixty.every((c) => c.status === 101));
    sixty.forEach((c, i) => c.send(hello(`Student ${i}`)));
    await Promise.all(sixty.map((c) => c.wait('welcome')));
    const more = await Promise.all(Array.from({ length: PER_ADDRESS.open - 60 + 5 }, () => open(s.port)));
    assert.equal(more.filter((c) => c.status === 429).length, 5);
    more.forEach((c) => c.status === 101 && c.ws.close());
    await pause(100);
    assert.equal((await open(s.port)).status, 101);
  } finally { s.close(); }
  const joins = new Addresses();
  assert.equal(Array.from({ length: PER_ADDRESS.joins + 3 }, () => joins.join('1.2.3.4')).filter(Boolean).length, PER_ADDRESS.joins);
  assert.ok(joins.join('5.6.7.8'));
});

test('an address cannot be faked with a header', async () => {
  const req = (headers: Record<string, string>, remoteAddress = '10.0.0.1') => ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage;
  const fake = { 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '6.6.6.6', 'true-client-ip': '6.6.6.6', 'cf-connecting-ip': '6.6.6.6' };
  assert.equal(clientAddress(req(fake)), '10.0.0.1', 'with no proxy in front, headers mean nothing');
  assert.equal(clientAddress(req({ ...fake, 'cf-connecting-ip': '9.9.9.9' }), 'cf-connecting-ip'), '9.9.9.9', 'behind Render only the header Cloudflare writes counts');
  assert.equal(clientAddress(req({}, '::ffff:10.0.0.1')), '10.0.0.1');
  assert.equal(clientAddress(req({}, '2001:db8:0:7::1')), clientAddress(req({}, '2001:0db8:0:7:aaaa:bbbb:cccc:dddd')), 'one IPv6 network counts once');
  assert.notEqual(clientAddress(req({}, '2001:db8:0:7::1')), clientAddress(req({}, '2001:db8:0:8::1')));
  const s = await startServer({ openGate: true, port: 0, adminKey: KEY });
  try {
    const guess = async (i: number) => { const c = await join(s.port, 'G', undefined, { 'x-forwarded-for': `6.6.6.${i}`, 'cf-connecting-ip': `6.6.6.${i}` }); c.send({ t: 'admin:login', key: 'no' }); return c; };
    const all = await Promise.all(Array.from({ length: PER_ADDRESS.adminTries + 1 }, (_, i) => guess(i)));
    await pause();
    assert.equal(all.filter((c) => c.all('error').some((m) => m.code === 'rate')).length, 1, 'new fake addresses give no new guesses');
  } finally { s.close(); }
});

test('mute, report, kick, admin mute and the word filter work the same inside the woods', async () => {
  const s = await startServer({ openGate: true, port: 0, adminKey: KEY });
  try {
    const w = await admin(s.port), [a, b, c] = await Promise.all(['Asha', 'Bibhu', 'Chitra'].map((name, i) => player(s.port, name, 'campus', 'abc'[i]!.repeat(32))));
    await Promise.all([a!, b!, c!].map((p) => p.enter()));
    const said = (p: typeof a, text: string) => p!.log.some((m) => m.t === 'chat' && m.text === text);
    b!.send({ t: 'chat', text: 'g a n d u' });
    await b!.wait('error', (m) => m.code === 'words');
    b!.send({ t: 'chat', text: 'one' });
    await c!.wait('chat', (m) => m.text === 'one');
    a!.send({ t: 'mute', id: b!.id, on: true });
    await a!.wait('muted', (m) => m.ids.includes(b!.id));
    b!.send({ t: 'chat', text: 'two' });
    await c!.wait('chat', (m) => m.text === 'two');
    assert.ok(said(a, 'one') && !said(a, 'two') && !c!.log.some((m) => m.t === 'chat' && m.text === 'g a n d u'));
    a!.send({ t: 'report', id: b!.id });
    const { reports: [r] } = await w.wait('reports', (m) => !m.all);
    assert.deepEqual([r!.playerId, r!.by, r!.chat.map((l) => l.text)], [b!.id, 'Asha', ['one', 'two']]);
    w.send({ t: 'admin', act: 'mute', id: b!.id });
    await w.wait('info', (m) => m.message === 'Muted for everyone');
    b!.send({ t: 'chat', text: 'three' });
    await b!.wait('error', (m) => m.code === 'silenced');
    w.send({ t: 'admin', act: 'kick', id: b!.id });
    await b!.wait('error', (m) => m.code === 'kicked');
    await c!.wait('left', (m) => m.id === b!.id);
    assert.ok(!said(c, 'three'));
    // Back in the same spot, and still muted.
    const back = await player(s.port, 'Bibhu', 'campus', 'b'.repeat(32));
    assert.ok(back.welcome.players.find((p) => p.id === back.id)!.woods);
    back.send({ t: 'chat', text: 'four' });
    await back.wait('error', (m) => m.code === 'silenced');
    w.send({ t: 'admin', act: 'ban', id: back.id });
    await back.wait('error', (m) => m.code === 'banned');
  } finally { s.close(); }
});
