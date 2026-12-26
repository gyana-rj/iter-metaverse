import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { CAMP, GUARD, LOOP, SPRINT_SPEED, START, WOODS_GATE, type ClientMessage, istDay, woodsHeight } from '@iter/shared';
import { spotBeside } from '../src/guardian.ts';
import { DEN, HunterDirector, type Hunter, type Prey } from '../src/hunter.ts';
import { startServer } from '../src/index.ts';
import { Limiter } from '../src/limiter.ts';
import { clear, mayStand } from '../src/nav.ts';
import { player, sleep } from './player.ts';

const KEY = 'owner key', T = (c: string) => c.repeat(32), far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
/** Deep in the woods, where someone can be reached from all sides. */
const DEEP = LOOP.map(([x, z]) => ({ x, z })).filter((p) => far(p, DEN) > 48 && far(p, CAMP) > 60 && spotBeside(p, undefined) && [1, 2, 3].every((d) => clear(p, { x: p.x + d, z: p.z }) || clear(p, { x: p.x - d, z: p.z })))[0]!;
type Server = Awaited<ReturnType<typeof startServer>>;
type P = Awaited<ReturnType<typeof player>>;

async function scene(names = ['Asha'], options: Parameters<typeof startServer>[0] = {}) {
  const s: Server = await startServer({ openGate: true, port: 0, ownerKey: KEY, ...options });
  const g = await player(s.port, 'Gyana', 'campus', T('f')), others: P[] = [];
  for (const [i, n] of names.entries()) others.push(await player(s.port, n, 'campus', T('abcde'[i]!)));
  const room = s.rooms.get('campus')!;
  g.send({ t: 'owner:login', key: KEY });
  await g.wait('powers');
  /** Straight to a place, as if they had walked there. */
  const put = (p: P, x: number, z: number, woods = true) => { const o = room.players.get(p.id)!; Object.assign(o, { x, z, y: woods ? woodsHeight(x, z) : 0, woods, calm: false, wasAt: [x, z] }); Object.assign(p.at, { x, z, y: o.y, seq: o.seq }); };
  const inner = room as unknown as { office: { powers: { at: Map<string, number>; saved: number } }; hunt: { visits: Map<number, object>; quietUntil: number } };
  const hunt = (kind: Hunter['kind'], stage: Hunter['stage'], target: P, at: { x: number; z: number }) => {
    const now = performance.now();
    inner.hunt.visits.set(target.id, { since: now - 1e6, danger: 0, need: 9 });
    room.hunt.hunter = { kind, stage, since: now, until: now + 5000, ...at, yaw: Math.atan2(target.at.x - at.x, target.at.z - at.z), move: 'idle', moveAt: now, target: target.id, end: now + 40_000, restUntil: 0, shown: stage !== 'warn' };
  };
  return { s, g, others, room, put, hunt, /** As if enough time had passed. */ fresh: () => { room.players.get(g.id)!.limits.action = new Limiter(6, 3000); inner.office.powers.at.clear(); inner.hunt.quietUntil = 0; }, saved: () => inner.office.powers.saved };
}
const count = (p: P, t: string) => p.log.filter((m) => m.t === t).length;

describe('the Guardian', { concurrency: 4 }, () => {
  test('a strike saves someone at every stage of a hunt, and the hunter leaves for a minute', async () => {
    const { s, g, others: [a], room, put, hunt, fresh, saved } = await scene();
    try {
      put(g, DEEP.x + 1.5, DEEP.z); put(a!, DEEP.x, DEEP.z);
      let n = 0;
      for (const [kind, stage] of [['werewolf', 'warn'], ['werewolf', 'stalk'], ['werewolf', 'chase'], ['werewolf', 'hold'], ['werewolf', 'flinch'], ['werewolf', 'back'], ['bear', 'roar'], ['bear', 'watch'], ['bear', 'bluff'], ['bear', 'charge']] as const) {
        fresh();
        (room as unknown as { safeUntil: Map<number, number> }).safeUntil.clear();
        hunt(kind, stage, a!, { x: DEEP.x + 9, z: DEEP.z });
        assert.equal(room.hunt.danger?.id, a!.id, stage);
        g.send({ t: 'power', act: 'strike' });
        for (let i = 0; i < 40 && saved() === n; i++) await sleep(10);
        assert.equal(saved(), ++n, `${kind} ${stage}`);
        assert.equal(room.hunt.danger, undefined);
        assert.ok(stage === 'warn' ? !room.hunt.hunter : room.hunt.hunter!.stage === 'leave', 'it runs away, unhurt');
      }
      assert.ok((await a!.wait('saved')).id === a!.id && count(a!, 'saved') === n && !count(a!, 'woken'));
      assert.equal(g.log.findLast((m) => m.t === 'powers')!.saved, n);
    } finally { s.close(); }
  });

  test('caught within 30 m: pinned for four seconds, helped up by reaching them, and safe afterwards', async () => {
    const { s, g, others: [a, b], room, put, hunt, saved } = await scene(['Asha', 'Bibhu']);
    try {
      const spot = spotBeside(DEEP, undefined)!;
      put(g, spot.x, spot.z); put(a!, DEEP.x, DEEP.z); put(b!, DEEP.x + 60, DEEP.z);
      hunt('werewolf', 'chase', a!, { x: DEEP.x + 0.6, z: DEEP.z });
      const { ms } = await a!.wait('pinned');
      assert.equal(ms, GUARD.pinMs);
      await a!.moved(() => true);
      const was = { ...room.players.get(a!.id)! };
      a!.send({ t: 'move', ...a!.at, x: was.x + 0.3, yaw: 0, anim: 1 });
      a!.send({ t: 'teleport', zoneId: 'cafeteria' });
      const { list } = await g.wait('danger', (m) => m.list.some((d) => d.pinned > 0));
      assert.deepEqual([list.length, list[0]!.id, list[0]!.by], [1, a!.id, 'werewolf']);
      await sleep(100);
      assert.ok(room.players.get(a!.id)!.x === was.x && room.players.get(a!.id)!.woods, 'nobody walks or travels out of it');
      put(g, DEEP.x + 1.5, DEEP.z);
      const done = await a!.wait('saved');
      assert.deepEqual([done.by, done.up, saved()], [g.id, true, 1]);
      hunt('werewolf', 'chase', a!, { x: DEEP.x + 3, z: DEEP.z });
      await sleep(400);
      assert.ok(count(a!, 'pinned') === 1 && !count(a!, 'woken') && room.players.get(a!.id)!.woods, 'nothing can catch them now');
      assert.ok(!count(a!, 'danger') && !count(b!, 'danger') && !count(b!, 'powers'), 'only the Guardian sees who is in danger');
    } finally { s.close(); }
  });

  test('too far away, or too late, and being caught works as it always has', async () => {
    const { s, g, others: [a], room, put, hunt, saved } = await scene();
    try {
      put(a!, DEEP.x, DEEP.z); put(g, DEEP.x + 34, DEEP.z);
      hunt('werewolf', 'chase', a!, { x: DEEP.x + 0.6, z: DEEP.z });
      await a!.wait('woken');
      assert.ok(!count(a!, 'pinned'));
      await a!.wait('correct', (m) => m.x < 1000);
      const from = performance.now();
      a!.log.length = 0;
      put(a!, DEEP.x, DEEP.z); put(g, DEEP.x + 8, DEEP.z);
      hunt('werewolf', 'chase', a!, { x: DEEP.x + 0.6, z: DEEP.z });
      await a!.wait('pinned');
      await sleep(GUARD.pinMs - 1000);
      assert.ok(!count(a!, 'woken'));
      await a!.wait('woken');
      assert.ok(performance.now() - from >= GUARD.pinMs && saved() === 0 && !room.hunt.hunter);
      await a!.wait('correct', (m) => m.x < 1000);
    } finally { s.close(); }
  });

  test('two in danger at once: both are listed, and one strike frees both', async () => {
    const { s, g, others: [a, b, c], room, put, hunt, saved } = await scene(['Asha', 'Bibhu', 'Chitra']);
    try {
      put(g, DEEP.x + 5, DEEP.z); put(a!, DEEP.x, DEEP.z); put(b!, DEEP.x + 3, DEEP.z + 2); put(c!, DEEP.x + 50, DEEP.z);
      hunt('werewolf', 'chase', a!, { x: DEEP.x + 0.6, z: DEEP.z });
      room.fear.watcher = { x: b!.at.x + 1, z: b!.at.z, yaw: 0, target: b!.id, close: true, until: performance.now() + 9000, seen: false };
      const { list } = await g.wait('danger', (m) => m.list.filter((d) => d.pinned).length === 2);
      assert.deepEqual(list.map((d) => d.by).sort(), ['watcher', 'werewolf']);
      g.send({ t: 'power', act: 'strike' });
      await Promise.all([a!, b!].map((p) => p.wait('saved', (m) => m.id === p.id && m.up)));
      assert.equal(saved(), 2);
      await g.wait('danger', (m) => g.log.lastIndexOf(m) > g.log.indexOf(g.log.find((x) => x.t === 'saved')!) && !m.list.length);
      await sleep(100);
      assert.ok(!count(a!, 'woken') && !count(b!, 'woken') && !count(c!, 'danger'));
    } finally { s.close(); }
  });

  test('a pinned player who disconnects, and the Guardian who does', async () => {
    const { s, g, others: [a, b], room, put, hunt, saved } = await scene(['Asha', 'Bibhu']);
    try {
      put(g, DEEP.x + 9, DEEP.z); put(a!, DEEP.x, DEEP.z); put(b!, DEEP.x + 60, DEEP.z);
      hunt('werewolf', 'chase', a!, { x: DEEP.x + 0.6, z: DEEP.z });
      await a!.wait('pinned');
      a!.ws.close();
      await g.wait('pinned', (m) => m.ms === 0);
      await sleep(120);
      assert.ok(!room.pins.size && saved() === 0 && room.hunt.hunter?.stage !== 'pin', 'nothing is left behind');
      const again = await player(s.port, 'Asha', 'campus', T('a'));
      again.send({ t: 'calm', on: false });
      room.hunt.hunter = null;
      put(again, DEEP.x, DEEP.z);
      hunt('werewolf', 'chase', again, { x: DEEP.x + 0.6, z: DEEP.z });
      await again.wait('pinned');
      g.ws.close();
      await again.wait('left', (m) => m.id === g.id);
      assert.ok(room.pins.size === 1 && !count(again, 'woken'), 'their four seconds go on');
      await sleep(GUARD.pinMs - 1500);
      await again.wait('woken');
      assert.ok(!room.pins.size && saved() === 0);
      const back = await player(s.port, 'Gyana', 'campus', T('f'));
      back.send({ t: 'power', act: 'strike' });
      await back.wait('error', (m) => m.code === 'denied');
    } finally { s.close(); }
  });

  test('the circle of light holds a werewolf off while it burns', async () => {
    const { s, g, others: [a], room, put, hunt } = await scene();
    try {
      const by = spotBeside(DEEP, undefined)!, k = 5 / far(by, DEEP); // inside the circle, too far to help someone up
      put(g, DEEP.x + (by.x - DEEP.x) * k, DEEP.z + (by.z - DEEP.z) * k); put(a!, DEEP.x, DEEP.z);
      g.send({ t: 'power', act: 'light' });
      assert.equal((await a!.wait('glow')).ms, GUARD.lightMs);
      hunt('werewolf', 'chase', a!, { x: DEEP.x + 1, z: DEEP.z });
      room.fear.watcher = { x: a!.at.x + 1, z: a!.at.z, yaw: 0, target: a!.id, close: true, until: performance.now() + 9000, seen: false };
      await sleep(1500);
      assert.ok(room.hunt.hunter!.stage === 'hold' && !room.fear.watcher && !count(a!, 'pinned') && !count(a!, 'woken'));
      (room as unknown as { glowUntil: number }).glowUntil = 1;
      await a!.wait('glow', (m) => m.ms === 0);
      await sleep(100);
      assert.ok(['chase', 'pin'].includes(room.hunt.hunter!.stage), 'and then it comes');
      const seen = () => g.log.filter((m) => m.t === 'glow' && m.ms > 0).length;
      g.send({ t: 'power', act: 'light' });
      await sleep(80);
      assert.equal(seen(), 1, '45 seconds between two');
    } finally { s.close(); }
  });

  test('"Go to them" lands 8 to 12 m away, from the campus too, and only for someone in danger', async () => {
    const { s, g, others: [a, b], room, put, hunt } = await scene(['Asha', 'Bibhu']);
    try {
      put(a!, DEEP.x, DEEP.z); put(b!, DEEP.x + 5, DEEP.z);
      hunt('werewolf', 'stalk', a!, { x: DEEP.x + 19, z: DEEP.z });
      g.send({ t: 'power', act: 'go', id: b!.id });
      await g.wait('info', (m) => m.message === 'They are safe now');
      g.send({ t: 'power', act: 'go', id: a!.id });
      const at = await g.wait('correct', (m) => m.x > 1000), d = far(at, a!.at);
      assert.ok(d >= 8 && d <= 12 && mayStand(at.x, at.z) && far(at, room.hunt.hunter!) > 6, `${d}`);
      g.send({ t: 'power', act: 'go', id: a!.id });
      await g.wait('info', (m) => m.message === 'Not ready yet');
    } finally { s.close(); }
    for (let i = 0; i < LOOP.length; i += 3) { const p = { x: LOOP[i]![0], z: LOOP[i]![1] }, q = spotBeside(p, { x: p.x + 2, z: p.z }); if (q) assert.ok(far(p, q) >= 8 && far(p, q) <= 12 && mayStand(q.x, q.z)); }
  });

  test('a normal player who sends every Guardian message gets nothing, and nobody notices', async () => {
    const { s, g, others: [a, b], put, hunt, room, saved } = await scene(['Asha', 'Bibhu']);
    try {
      put(a!, DEEP.x + 4, DEEP.z); put(b!, DEEP.x, DEEP.z);
      hunt('werewolf', 'stalk', b!, { x: DEEP.x + 14, z: DEEP.z });
      const all: ClientMessage[] = [...(['go', 'strike', 'light', 'call', 'fireworks', 'momos'] as const).map((act) => ({ t: 'power' as const, act, id: b!.id })), { t: 'announce', text: 'hello' }, { t: 'owner:look', on: true }];
      for (const m of all) { a!.send(m); await sleep(20); }
      a!.send({ t: 'invited', yes: true });
      a!.send({ t: 'owner:out' });
      await sleep(150);
      assert.equal(a!.log.filter((m) => m.t === 'error' && m.code === 'denied').length, all.length);
      for (const p of [a!, b!, g]) assert.ok(!['strike', 'glow', 'invite', 'fireworks', 'announce', 'saved'].some((t) => count(p, t)));
      assert.ok(!count(a!, 'danger') && !count(a!, 'powers') && saved() === 0 && room.hunt.danger?.id === b!.id && !b!.log.some((m) => m.t === 'goods'));
      assert.ok(room.players.get(g.id)!.guardian);
      g.send({ t: 'owner:look', on: false });
      await g.wait('guardian', (m) => !m.on);
      g.send({ t: 'power', act: 'strike' });
      await g.wait('error', (m) => m.code === 'denied'); // as a normal student the owner has none either
    } finally { s.close(); }
  });

  test('on campus: faster and higher for the Guardian only, and not in a game', async () => {
    const { s, g, others: [a], room, put } = await scene();
    try {
      const run = async (p: P, speed: number, y = 0) => {
        put(p, START.x, START.z - 2, false);
        p.log.length = 0;
        // Along the open road beside the start.
        room.players.get(p.id)!.limits.travel.take(1.1); // no metres saved up
        const o = room.players.get(p.id)!, dir = [Math.sin(START.yaw), Math.cos(START.yaw)] as const;
        for (let i = 0; i < 24; i++) { p.at.x += dir[0] * speed * 0.05; p.at.z += dir[1] * speed * 0.05; p.at.y = y; p.send({ t: 'move', ...p.at, yaw: 0, anim: 2 }); await sleep(50); }
        await sleep(60);
        const pulled = count(p, 'correct');
        p.at.seq = o.seq;
        return pulled;
      };
      assert.equal(await run(g, SPRINT_SPEED * GUARD.run * 0.97), 0);
      assert.ok(await run(a!, SPRINT_SPEED * GUARD.run * 0.97) > 0, 'everyone else is held to the usual speed');
      assert.ok(await run(g, SPRINT_SPEED * 2.2) > 0, 'the Guardian to theirs');
      assert.equal(await run(g, 3, 3.6), 0);
      assert.ok(await run(a!, 3, 3.6) > 0);
      assert.ok(await run(g, 3, 4.2) > 0, 'no flying');
      room.rush.start(performance.now());
      await sleep(1700);
      assert.ok(await run(g, SPRINT_SPEED * GUARD.run * 0.97) > 0, 'Relic Rush');
      g.send({ t: 'power', act: 'fireworks' });
      await g.wait('info', (m) => m.message === 'Powers are off during a game');
    } finally { s.close(); }
  });

  test('calls can be refused, fireworks and announcements are limited, and momos come once a day', async () => {
    let now = Date.now();
    const file = join(mkdtempSync(join(tmpdir(), 'iter-guard-')), 'g.json'), { s, g, others: [a, b, c], room, put, fresh } = await scene(['Asha', 'Bibhu', 'Chitra'], { guardianFile: file, now: () => now });
    try {
      const chief = room.players.get(g.id)!;
      put(c!, DEEP.x, DEEP.z);
      g.send({ t: 'power', act: 'call' });
      await Promise.all([a!, b!, c!].map((p) => p.wait('invite')));
      put(a!, 60, 20, false);
      const stay = { x: room.players.get(b!.id)!.x };
      a!.send({ t: 'invited', yes: true }); b!.send({ t: 'invited', yes: false }); c!.send({ t: 'invited', yes: true });
      await a!.moved(() => true);
      assert.ok(far(room.players.get(a!.id)!, chief) < 6);
      await c!.moved((m) => m.x < 1000);
      b!.send({ t: 'invited', yes: true });
      await sleep(60);
      assert.equal(room.players.get(b!.id)!.x, stay.x, 'no means no');
      for (let i = 0; i < 2; i++) g.send({ t: 'power', act: 'fireworks' });
      g.send({ t: 'announce', text: 'g a n d u' });
      await g.wait('error', (m) => m.code === 'words');
      g.send({ t: 'announce', text: 'Fest at six!' });
      g.send({ t: 'announce', text: 'again' });
      assert.equal((await b!.wait('announce')).text, 'Fest at six!');
      await g.wait('error', (m) => m.code === 'rate');
      await sleep(3100);
      put(c!, DEEP.x, DEEP.z);
      room.players.get(b!.id)!.goods = { item: 'fried', left: 1 };
      g.send({ t: 'power', act: 'momos' });
      await a!.wait('goods', (m) => m.id === a!.id && m.goods?.item === 'steamed');
      await sleep(120);
      assert.ok(room.players.get(b!.id)!.goods!.item === 'fried' && !room.players.get(c!.id)!.goods, 'full hands, or in the woods: it waits');
      b!.send({ t: 'goods', act: 'bite' });
      await b!.wait('goods', (m) => m.id === b!.id && m.goods?.item === 'steamed');
      fresh();
      g.send({ t: 'power', act: 'momos' });
      await g.wait('info', (m) => /Again tomorrow/.test(m.message));
      assert.deepEqual([count(b!, 'fireworks'), count(b!, 'announce')], [1, 1]);
      now += 86_400_000;
      g.send({ t: 'power', act: 'momos' });
      await sleep(80);
      assert.equal(count(g, 'info') > 0 && g.log.filter((m) => m.t === 'info' && /Again/.test(m.message)).length, 1, 'a new day');
    } finally { s.close(); }
    const next = await startServer({ port: 0, ownerKey: KEY, guardianFile: file, now: () => now });
    try {
      const p = await player(next.port, 'Gyana', 'campus', T('f'));
      p.send({ t: 'owner:login', key: KEY });
      assert.equal((await p.wait('powers')).momos, false, `remembered over a restart, day ${istDay(now)}`);
    } finally { next.close(); }
  });

  test('no XP with powers on, and no ears or eyes where the Guardian is not', async () => {
    const { s, g, others: [a, b], room, put } = await scene(['Asha', 'Bibhu'], { directVoice: true });
    try {
      room.award(room.players.get(g.id)!, 'goal');
      room.award(room.players.get(a!.id)!, 'goal');
      await a!.wait('progress');
      assert.ok(!count(g, 'progress'));
      g.send({ t: 'owner:look', on: false });
      await g.wait('guardian', (m) => !m.on);
      room.award(room.players.get(g.id)!, 'goal');
      await g.wait('progress');
      g.send({ t: 'owner:look', on: true });
      put(a!, CAMP.x + 3, CAMP.z); put(b!, CAMP.x, CAMP.z + 3); put(g, DEEP.x, DEEP.z);
      a!.send({ t: 'chat', text: 'just us', camp: true });
      await b!.wait('chat');
      g.send({ t: 'voice', on: true });
      await g.wait('error', (m) => m.code === 'voice');
      await sleep(60);
      assert.ok(!count(g, 'chat') && !count(g, 'voice'));
      assert.ok(room.players.has(g.id) && a!.log.some((m) => m.t === 'guardian' && m.id === g.id && m.on), 'everyone sees them');
    } finally { s.close(); }
  });
});

test('a hunter never picks the Guardian, and still hunts the friend beside them', () => {
  const d = new HunterDirector(() => 0.4), prey = (id: number, calm: boolean): Prey => ({ id, x: DEEP.x + id, z: DEEP.z, gaze: 0, lantern: true, calm, speed: 0, torch: false, busy: false });
  const all = [prey(1, true), prey(2, false)], hunted = new Set<number>();
  for (let now = 0; now < 1_200_000; now += 50) { d.tick(now, 0.05, all, [], false); if (d.danger) hunted.add(d.danger.id); }
  assert.deepEqual([...hunted], [2]);
});

test('nobody is taken into the fog at the gate of the woods, where the screen is covered', () => {
  for (let x = WOODS_GATE.x + 3; x < WOODS_GATE.x + 16; x += 1.5) for (let z = -40; z < 60; z += 5) for (const hunter of [undefined, { x: x + 7, z }]) {
    const spot = spotBeside({ x, z }, hunter);
    assert.ok(!spot || spot.x > WOODS_GATE.x + 3, `${x}, ${z}`);
  }
});
