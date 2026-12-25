import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { COSMETICS, canWear, challengesFor, istDay, istWeek, levelOf, levelStart, type ServerMessage } from '@iter/shared';
import { WebSocket } from 'ws';
import { startServer } from '../src/index.ts';
import { Profiles, hashToken } from '../src/profiles.ts';

const NOW = Date.UTC(2026, 11, 23, 6); // a Wednesday
const file = () => join(mkdtempSync(join(tmpdir(), 'iter-')), 'profiles.json');
const who = (name: string, hostel: 'BH-1' | 'BH-2' | 'Day Scholar' = 'BH-1') => ({ name, hostel });
const TOKEN = 'a1'.repeat(16);

test('levels follow the curve, and cosmetics need theirs', () => {
  assert.deepEqual([0, 49, 50, 199, 200, 18_050].map(levelOf), [1, 1, 2, 2, 3, 20]);
  for (let l = 1; l < 30; l++) assert.ok(levelOf(levelStart(l)) === l && (l === 1 || levelOf(levelStart(l) - 1) === l - 1));
  assert.ok(COSMETICS.length === 14 && COSMETICS.every((c) => c.light || c.buy || (c.level >= 2 && c.level <= 20)));
  assert.equal(canWear({ cap: 'cap-gold' }, 13, 0), false);
  assert.equal(canWear({ cap: 'cap-gold' }, 14, 0), true);
  assert.equal(canWear({ cap: 'stripes' }, 20, 0), false, 'wrong slot');
  assert.deepEqual([[], ['shades']].map((own) => canWear({ shades: 'shades' }, 20, 1, own)), [false, true], 'bought, not earned');
  assert.equal(canWear({ cap: 'crown' }, 99, 0), false, 'no such item');
});

test('days and weeks turn over at midnight in India', () => {
  const midnight = Date.UTC(2026, 11, 20, 18, 30); // Monday 21 December 00:00 IST
  assert.equal(istDay(midnight), istDay(midnight - 1) + 1);
  assert.equal(istWeek(midnight), istWeek(midnight - 1) + 1);
  assert.equal(istWeek(midnight + 7 * 86_400_000 - 1), istWeek(midnight));
  assert.equal(istDay(Date.UTC(2026, 11, 21)), istDay(midnight), 'midnight UTC changes nothing');
  const p = new Profiles();
  p.award('k', who('A'), 'goal', midnight - 1);
  const done = (now: number) => p.progress('k', now).today.reduce((n, c) => n + c.done, 0);
  assert.equal(done(midnight), 0);
  for (let d = 0; d < 60; d++) assert.equal(new Set(challengesFor(d).map((c) => c.feat)).size, 3);
  assert.notDeepEqual(challengesFor(1), challengesFor(2));
});

test('XP, personal bests and daily challenges add up', () => {
  const p = new Profiles();
  p.award('k', who('A'), 'goal', NOW);
  assert.deepEqual(p.award('k', who('A'), 'win', NOW), { level: 2, levelUp: true });
  p.award('k', who('A'), 'lap', NOW, 40_000);
  assert.equal(p.progress('k', NOW).xp, 20 + 50 + 15 + 30);
  p.award('k', who('A'), 'lap', NOW, 41_000);
  const now = p.progress('k', NOW);
  assert.deepEqual([now.xp, now.bestLap, now.goals, now.wins], [130, 40_000, 1, 1]);
});

test('the league averages the best five, always over five, and resets on Monday', () => {
  const p = new Profiles();
  for (let i = 0; i < 9; i++) p.award(`big${i}`, who(`B${i}`, 'BH-1'), 'goal', NOW); // nine people, 20 each
  for (let i = 0; i < 2; i++) for (let n = 0; n < 2; n++) p.award(`small${i}`, who(`S${i}`, 'BH-2'), 'win', NOW); // two people, 100 each
  assert.deepEqual(p.board(NOW).hostels, [{ hostel: 'BH-2', points: 40, players: 2 }, { hostel: 'BH-1', points: 20, players: 9 }]);
  assert.equal(p.join('small0', who('S0', 'Day Scholar'), NOW).hostel, 'BH-2', 'locked once points are earned');
  const monday = Date.UTC(2026, 11, 27, 18, 30);
  assert.equal(p.board(monday - 1).hostels.length, 2);
  assert.deepEqual(p.board(monday).hostels, []);
  assert.equal(p.join('small0', who('S0', 'Day Scholar'), monday).hostel, 'Day Scholar', 'free to move again');
  p.award('small0', who('S0', 'Day Scholar'), 'goal', monday);
  assert.deepEqual(p.board(monday).hostels, [{ hostel: 'Day Scholar', points: 4, players: 1 }]);
  assert.equal(p.progress('small0', monday).xp, 120, 'XP is for good; only league points reset');
});

test('progress is saved, and a damaged file is set aside instead of stopping the server', async () => {
  const f = file(), a = new Profiles(f);
  a.award('k', who('A'), 'goal', NOW);
  a.setRecord({ name: 'A', ms: 1, ghost: [[0, 0, 0]] });
  a.flush();
  const b = new Profiles(f);
  assert.equal(b.progress('k', NOW).goals, 1);
  assert.equal(b.record?.name, 'A');
  for (const junk of ['{oops', 'null', '[]', '{"players":3}']) {
    writeFileSync(f, junk);
    const s = await startServer({ openGate: true, port: 0, profilesFile: f });
    s.close();
  }
  assert.ok(existsSync(`${f}.bad`));
  writeFileSync(f, JSON.stringify({ players: { good: { ...JSON.parse('{"name":"G","hostel":"BH-1","xp":50,"goals":1,"wins":0,"relics":0,"bestLap":null,"look":{},"week":0,"points":0,"day":0,"today":{}}') }, bad: { xp: 'lots' } } }));
  assert.equal(new Profiles(f).progress('good', NOW).level, 2, 'one bad entry does not lose the rest');
});

async function enter(port: number, token: string, room = 'campus', name = 'Asha') {
  const ws = new WebSocket(`ws://localhost:${port}/ws`), raw: string[] = [];
  let closed = false;
  ws.on('message', (d) => raw.push(String(d)));
  ws.on('close', () => { closed = true; });
  await new Promise((r) => ws.once('open', r));
  const say = (m: object) => ws.send(JSON.stringify(m));
  const wait = async (ok: (m: ServerMessage) => boolean) => {
    for (let i = 0; i < 200; i++) {
      const hit = raw.map((r) => JSON.parse(r) as ServerMessage).find(ok);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('never came');
  };
  say({ t: 'join', name, badge: "CSE '27", hostel: 'BH-1', color: '#e4572e', room, token });
  const welcome = await wait((m) => m.t === 'welcome') as Extract<ServerMessage, { t: 'welcome' }>;
  return { ws, raw, say, wait, welcome, closed: () => closed };
}

test('tokens stay secret, XP cannot be claimed, locked cosmetics are refused, and the newest tab wins', async () => {
  const f = file(), seeded = new Profiles(f);
  seeded.award(hashToken(TOKEN), who('Asha'), 'win', Date.now()); // level 2: stripes only
  seeded.flush();
  const s = await startServer({ openGate: true, port: 0, profilesFile: f });
  try {
    const watcher = await enter(s.port, 'b2'.repeat(16), 'campus', 'Watcher'), a = await enter(s.port, TOKEN);
    assert.equal(a.welcome.progress?.xp, 50);
    const invalid = (n: number) => { const from = a.raw.length; return async () => { while (a.raw.slice(from).filter((r) => r.includes('"invalid"')).length < n) await new Promise((r) => setTimeout(r, 10)); }; };
    const refused = invalid(4);
    a.say({ t: 'progress', xp: 9999 });
    a.say({ t: 'award', feat: 'goal' });
    a.say({ t: 'level', level: 20 });
    a.say({ t: 'look', look: { cap: 'cap-gold' } });
    await refused();
    a.say({ t: 'look', look: { pattern: 'stripes' } });
    await watcher.wait((m) => m.t === 'look' && m.id === a.welcome.id && m.look.pattern === 'stripes');
    assert.ok(!watcher.raw.some((r) => r.includes('cap-gold')));

    const again = await enter(s.port, TOKEN);
    await a.wait((m) => m.t === 'error' && m.code === 'replaced');
    await watcher.wait((m) => m.t === 'left' && m.id === a.welcome.id);
    assert.equal(again.welcome.players.filter((p) => p.name === 'Asha').length, 1);
    assert.deepEqual([again.welcome.progress!.xp, again.welcome.progress!.look], [50, { pattern: 'stripes' }]);
    for (let i = 0; i < 50 && !a.closed(); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(a.closed());
    for (const c of [watcher, a, again]) for (const r of c.raw) assert.ok(!r.includes(TOKEN) && !r.includes(hashToken(TOKEN)), 'identity leaked');
  } finally { s.close(); }
  assert.ok(!readFileSync(f, 'utf8').includes(TOKEN), 'only the hash is on disk');
});

test('other rooms show your level but save nothing except the day\'s coins, which all rooms share', async () => {
  const f = file(), s = await startServer({ openGate: true, port: 0, profilesFile: f });
  const a = await enter(s.port, TOKEN, 'friends');
  assert.equal(a.welcome.progress?.xp, 0);
  a.say({ t: 'look', look: {} });
  await a.wait((m) => m.t === 'look');
  s.close();
  const saved = JSON.parse(readFileSync(f, 'utf8'));
  assert.deepEqual([saved.players, saved.record, Object.values(saved.purses).map((q) => (q as { coins: number }).coins)], [{}, null, [100]]);
});
