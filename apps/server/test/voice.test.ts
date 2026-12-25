import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, describe, test } from 'node:test';
import { VOICE_MAX, type ClientMessage } from '@iter/shared';
import { startServer } from '../src/index.ts';
import { TURN_TTL_S, Voice, relayOnly, turnServer } from '../src/voice.ts';
import { player, sleep } from './player.ts';

type P = Awaited<ReturnType<typeof player>>;
const HOST = 'candidate:1 1 udp 2 192.168.1.7 5000 typ host', RELAY = 'candidate:2 1 udp 1 203.0.113.5 6000 typ relay raddr 0.0.0.0 rport 0';
const ice = (candidate: string) => ({ candidate, sdpMid: '0', sdpMLineIndex: 0 });
const offer = (to: number, sdp = 'v=0\r\n'): ClientMessage => ({ t: 'signal', to, sdp: { type: 'offer', sdp } });
const arrive = async (p: P) => { await p.enter(); for (const [x, z] of [[1935, 24.5], [1947.6, 19]] as const) await p.go(x, z); };
/** Joins and waits until the list says so. */
const join = async (p: P) => { p.send({ t: 'voice', on: true }); await p.wait('camp', (m) => !!m.camp.voice?.includes(p.id)); };
const last = (p: P) => p.log.findLast((m) => m.t === 'camp')?.camp.voice;
const until = async (ok: () => boolean, what: string) => { for (let i = 0; i < 300; i++) { if (ok()) return; await sleep(10); } assert.fail(what); };

describe('voice rules', () => {
  test('eight people fit, a ninth does not until someone leaves', () => {
    const v = new Voice();
    for (let i = 1; i <= VOICE_MAX; i++) assert.ok(v.join(i, `w${i}`));
    assert.equal(VOICE_MAX, 8);
    assert.ok(v.join(3, 'w3') && v.ids.length === 8, 'joining twice takes one place');
    assert.ok(!v.join(9, 'w9') && !v.joins(1, 9));
    assert.ok(v.leave(2) && !v.leave(2) && v.join(9, 'w9') && v.joins(1, 9) && !v.joins(1, 1));
  });
  test('three different people who were in voice are needed, not three reports', () => {
    const v = new Voice();
    ['bad', 'a', 'b', 'c'].forEach((w, i) => v.join(i + 1, w));
    assert.ok(![v.report('bad', 'a'), v.report('bad', 'a'), v.report('bad', 'bad'), v.report('bad', 'outside'), v.report('bad', 'b')].some(Boolean));
    v.leave(4);
    assert.ok(v.report('bad', 'c'), 'someone who has just left still counts');
    for (const id of [1, 2, 3]) v.leave(id);
    ['bad', 'c'].forEach((w, i) => v.join(i + 1, w));
    assert.ok(!v.report('bad', 'c'), 'a new session starts from none');
  });
  test('TURN credentials end within the hour, match coturn and say nothing about the secret or the player', () => {
    const now = 1_800_000_000_000, s = turnServer({ urls: ['turn:t:3478'], secret: 'hush' }, now), [ends] = s.username.split(':');
    assert.equal(Number(ends), now / 1000 + TURN_TTL_S);
    assert.ok(TURN_TTL_S <= 3600);
    assert.equal(s.credential, createHmac('sha1', 'hush').update(s.username).digest('base64'));
    assert.ok(!JSON.stringify(s).includes('hush') && turnServer({ urls: [], secret: 'hush' }, now).username !== s.username);
  });
  test('with TURN, addresses that are not a relay are taken out', () => {
    const r = relayOnly({ sdp: { type: 'offer', sdp: `v=0\r\na=${HOST}\r\na=${RELAY}\r\na=mid:0\r\n` }, ice: [ice(HOST), ice(RELAY)] });
    assert.equal(r.sdp!.sdp, `v=0\r\na=${RELAY}\r\na=mid:0\r\n`);
    assert.deepEqual(r.ice, [ice(RELAY)]);
  });
});

describe('voice on the server', { concurrency: true }, async () => {
  const direct = await startServer({ openGate: true, port: 0, directVoice: true, adminKey: 'k'.repeat(20) }), relay = await startServer({ openGate: true, port: 0, turn: { urls: ['turn:t.example:3478'], secret: 'very-secret' } }), none = await startServer({ openGate: true, port: 0 });
  after(() => { direct.close(); relay.close(); none.close(); });

  test('signals pass only between two people in voice at the camp, within size and rate; walking away ends it', async () => {
    const [a, b, c] = await Promise.all(['Asha', 'Bibhu', 'Chitra'].map((n) => player(direct.port, n, 'v-a'))) as [P, P, P];
    await a.enter();
    a.send({ t: 'voice', on: true });
    await a.wait('error', (m) => m.code === 'voice'); // in the woods, but not at the fire
    await Promise.all([(async () => { for (const [x, z] of [[1935, 24.5], [1947.6, 19]] as const) await a.go(x, z); })(), arrive(b), arrive(c)]);
    await Promise.all([join(a), join(b)]);
    const v = await a.wait('voice');
    assert.deepEqual([v.servers, v.relay], [[], false]);
    a.send(offer(b.id));
    a.send({ t: 'signal', to: b.id, ice: [ice(HOST)] });
    a.send(offer(c.id)); // at the camp, not in voice
    c.send(offer(b.id, 'from outside'));
    a.send(offer(b.id, 'x'.repeat(7001)));
    await b.wait('signal', (m) => m.from === a.id && m.ice?.[0]?.candidate === HOST);
    await a.wait('error', (m) => m.code === 'invalid');
    await sleep(50);
    assert.ok(!c.log.some((m) => m.t === 'signal') && !b.log.some((m) => m.t === 'signal' && (m.from !== a.id || (m.sdp?.sdp.length ?? 0) > 100)));
    for (let i = 0; i < 140; i++) { b.send(offer(a.id, `n${i}`)); if (i % 20 === 0) await sleep(260); }
    await sleep(50);
    const got = a.log.filter((m) => m.t === 'signal').length;
    assert.ok(got >= 90 && got < 135, `${got} of 140 came through`);
    await b.go(1935, 24.5);
    await until(() => !last(a)?.includes(b.id), 'b is out of voice');
    a.send(offer(b.id, 'too late'));
    a.ws.close();
    await until(() => last(c)?.length === 0, 'closing the page leaves voice');
    assert.ok(!b.log.some((m) => m.t === 'signal' && m.sdp?.sdp === 'too late'));
    for (const p of [b, c]) p.ws.close();
  });

  test('three reports, an admin mute, a kick and a ban each cut voice at once', async () => {
    const tokens = 'abcde'.split('').map((c) => c.repeat(32)), all = await Promise.all(tokens.map((t, i) => player(direct.port, `P${i}`, 'v-b', t))), [bad, x, y, z, admin] = all as [P, P, P, P, P];
    await Promise.all(all.map(arrive));
    await Promise.all(all.map(join));
    admin.send({ t: 'admin:login', key: 'k'.repeat(20) });
    await admin.wait('reports', (m) => m.all);
    x.send({ t: 'report', id: bad.id }); x.send({ t: 'report', id: bad.id }); y.send({ t: 'report', id: bad.id });
    await y.wait('info');
    await sleep(60);
    assert.ok(last(x)?.includes(bad.id), 'two people are not enough');
    z.send({ t: 'report', id: bad.id });
    await until(() => !last(x)?.includes(bad.id), 'the third report removes them');
    await admin.wait('reports', (m) => !m.all && !!m.reports[0]?.note && m.reports[0].playerId === bad.id);
    const before = bad.log.length;
    bad.send({ t: 'voice', on: true });
    await until(() => bad.log.slice(before).some((m) => m.t === 'error' && m.code === 'voice'), 'and keeps them out');
    x.send({ t: 'signal', to: bad.id, ice: [ice(HOST)] });
    admin.send({ t: 'admin', act: 'mute', id: x.id });
    await until(() => !last(y)?.includes(x.id), 'admin mute');
    x.send({ t: 'voice', on: true });
    await x.wait('error', (m) => m.code === 'voice');
    admin.send({ t: 'admin', act: 'kick', id: y.id });
    await until(() => !last(z)?.includes(y.id), 'kick');
    admin.send({ t: 'admin', act: 'ban', id: z.id });
    await until(() => last(admin)?.join() === String(admin.id), 'ban');
    assert.ok(!bad.log.some((m) => m.t === 'signal'));
    for (const p of all) p.ws.close();
  });

  test('with TURN only relays are used and the secret stays here; without it voice is off', async () => {
    const [a, b, c] = await Promise.all([player(relay.port, 'Asha', 'v-c'), player(relay.port, 'Bibhu', 'v-c'), player(none.port, 'Chitra', 'v-c')]) as [P, P, P];
    await Promise.all([a, b, c].map(arrive));
    await Promise.all([a, b].map(join));
    const v = await a.wait('voice');
    assert.ok(v.relay && v.servers[0]!.credential && !JSON.stringify([...a.log, ...b.log]).includes('very-secret'));
    a.send({ t: 'signal', to: b.id, ice: [ice(HOST), ice(RELAY)] });
    assert.deepEqual((await b.wait('signal')).ice, [ice(RELAY)]);
    c.send({ t: 'voice', on: true });
    await c.wait('error', (m) => m.code === 'voice');
    assert.equal(last(c), null);
    for (const p of [a, b, c]) p.ws.close();
  });
});
