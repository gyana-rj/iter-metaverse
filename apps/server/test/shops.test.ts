import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { CHALLENGE_COINS, DAILY_COINS, ITEMS, type ItemId, MELT_MS, MOST_BLOCKS, PITCH, ROUTE, SHOPS, fromShop, iceBanned, iceCanLie, isBlocked, istDay, istStart, shopOf } from '@iter/shared';
import { startServer } from '../src/index.ts';
import { Ice, type Pusher } from '../src/ice.ts';
import { Profiles } from '../src/profiles.ts';
import { player, sleep } from './player.ts';

const TOKEN = (n: number) => String(n).repeat(32);
/** A server whose clock starts at `hour` today in India, and people who stand at a shop. */
async function campus(hour: number, file?: string) {
  const start = Date.now(), base = istStart(istDay(start)) + hour * 3_600_000, time = { skip: 0 };
  const s = await startServer({ port: 0, openGate: true, now: () => base + (Date.now() - start) + time.skip, ...(file && { profilesFile: file }) });
  const at = async (name: string, shop: Parameters<typeof shopOf>[0], n: number, room = 'campus') => {
    const p = await player(s.port, name, room, TOKEN(n));
    p.send({ t: 'teleport', zoneId: shop });
    await p.moved(() => true);
    const spot = fromShop(shopOf(shop), 0, 1.2);
    await p.go(spot.x, spot.z);
    await sleep(80);
    return p;
  };
  const coins = (p: Awaited<ReturnType<typeof player>>) => { const w = p.log.findLast((m) => m.t === 'wallet'); return w?.t === 'wallet' ? w : undefined; };
  return { ...s, at, coins, time, room: (name = 'campus') => s.rooms.get(name)! };
}
const got = (item: ItemId) => (m: { goods: { item: ItemId } | null }) => m.goods?.item === item;

test('two people buy at the same moment: both get theirs, and coins leave only when the thing is handed over', async () => {
  const c = await campus(17);
  try {
    const [a, b] = await Promise.all([c.at('Asha', 'gayatri', 1), c.at('Bina', 'gayatri', 2)]);
    assert.equal(c.coins(a)!.coins, DAILY_COINS);
    a.send({ t: 'buy', item: 'pen' });
    b.send({ t: 'buy', item: 'notebook' });
    a.send({ t: 'buy', item: 'pen' }); // pressed twice
    await b.wait('counter', (m) => m.line.length === 2);
    assert.equal(c.coins(a)!.coins, DAILY_COINS, 'nothing is taken while they wait');
    await Promise.all([a.wait('goods', (m) => m.id === a.id && got('pen')(m)), sleep(2_600)]);
    await b.wait('goods', (m) => m.id === b.id && got('notebook')(m));
    await sleep(100);
    assert.deepEqual([c.coins(a)!.coins, c.coins(b)!.coins], [DAILY_COINS - ITEMS.pen.price, DAILY_COINS - ITEMS.notebook.price]);
    assert.equal(a.log.filter((m) => m.t === 'goods' && m.id === a.id).length, 1);
    // What they keep is theirs: it goes into the bag and comes out again, and is not sold twice.
    a.send({ t: 'goods', act: 'away' });
    await a.wait('goods', (m) => m.id === a.id && !m.goods);
    a.send({ t: 'buy', item: 'pen' });
    await a.wait('info', (m) => /already/.test(m.message));
    a.send({ t: 'hold', item: 'pen' });
    await sleep(100);
    assert.equal(c.room().players.get(a.id)!.goods?.item, 'pen');
    a.send({ t: 'hold', item: 'file' }); // never bought
    await sleep(100);
    assert.equal(c.room().players.get(a.id)!.goods?.item, 'pen');
  } finally { c.close(); }
});

test('closed, too far away, too poor, and walking off: a plain answer and no coins taken', async () => {
  const c = await campus(10);
  try {
    const a = await c.at('Asha', 'momos', 1);
    a.send({ t: 'buy', item: 'spicy' });
    assert.match((await a.wait('info')).message, /Closed. Opens at 4 PM/);
    a.send({ t: 'buy', item: 'pen' }); // open, but over there
    await a.wait('info', (m) => /closer/.test(m.message));
    c.room().players.get(a.id)!; // still here
    a.send({ t: 'teleport', zoneId: 'books' });
    await a.moved(() => true);
    await sleep(80);
    a.send({ t: 'buy', item: 'print-fee' });
    await a.wait('info', (m) => /A-Block/.test(m.message));
    a.send({ t: 'buy', item: 'notes' });
    await a.wait('counter', (m) => m.line.length === 1);
    a.send({ t: 'teleport', zoneId: 'cafeteria' });
    await a.wait('info', (m) => /walked away/.test(m.message));
    assert.equal(c.coins(a)!.coins, DAILY_COINS);
    // Two blocks and a cup are 90; the next block is not for sale to them.
    const d = await c.at('Dev', 'dahi', 4);
    for (let i = 0; i < 2; i++) {
      d.log.length = 0;
      d.send({ t: 'buy', item: 'block' });
      await d.wait('goods', got('block')).catch(() => d.wait('goods', got('block')));
      d.send({ t: 'goods', act: 'down' });
      await d.wait('goods', (m) => !m.goods);
    }
    d.send({ t: 'buy', item: 'block' });
    await d.wait('info', (m) => /costs 40 coins and you have 20/.test(m.message));
  } finally { c.close(); }
});

test('a dropped connection never costs anything: orders are forgotten, food comes back, and a carried block is refunded', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'iter-')), 'profiles.json'), c = await campus(17, file);
  try {
    const a = await c.at('Asha', 'gayatri', 1);
    a.send({ t: 'buy', item: 'pen' });
    await a.wait('counter', (m) => m.line.length === 1);
    a.ws.terminate();
    await sleep(1_500);
    const b = await c.at('Asha', 'dahi', 1);
    assert.equal(c.coins(b)!.coins, DAILY_COINS, 'the pen was never paid for');
    b.send({ t: 'buy', item: 'cubes' });
    await b.wait('goods', got('cubes'));
    b.send({ t: 'goods', act: 'bite' });
    await b.wait('goods', (m) => m.goods?.left === 4);
    b.ws.terminate(); // perhaps before they ever saw it
    await sleep(80);
    const d = await c.at('Asha', 'dahi', 1);
    assert.deepEqual(d.welcome.players.find((p) => p.id === d.id)!.goods, { item: 'cubes', left: 4 });
    d.send({ t: 'goods', act: 'away' });
    await d.wait('goods', (m) => !m.goods);
    d.send({ t: 'buy', item: 'block' });
    await d.wait('goods', got('block')).catch(() => d.wait('goods', got('block')));
    assert.equal(c.coins(d)!.coins, DAILY_COINS - 50);
    d.ws.terminate();
    await sleep(80);
    assert.equal(c.room().ice.blocks.length, 0);
    const e = await player(c.port, 'Asha', 'campus', TOKEN(1));
    await e.wait('info', (m) => /40 coins back/.test(m.message));
    assert.equal(c.coins(e)!.coins, DAILY_COINS - 10);
  } finally { c.close(); }
  const saved = JSON.parse(readFileSync(file, 'utf8')) as { purses: Record<string, { coins: number }> };
  assert.deepEqual(Object.values(saved.purses).map((p) => p.coins), [DAILY_COINS - 10]);
  assert.ok(!JSON.stringify(saved).includes(TOKEN(1)));
});

test('friends share a plate: one each, only from close by, and it is empty after six', async () => {
  const c = await campus(17);
  try {
    const [a, b] = await Promise.all([c.at('Asha', 'momos', 1), c.at('Bina', 'momos', 2)]);
    a.send({ t: 'buy', item: 'spicy' });
    const line = await b.wait('counter', (m) => m.line.length === 1);
    assert.ok(line.ms <= 5_000);
    await sleep(4_000);
    assert.ok(!c.room().players.get(a.id)!.goods, 'five seconds on the plate');
    await a.wait('goods', got('spicy'));
    b.send({ t: 'take', id: a.id });
    assert.deepEqual({ ...(await a.wait('bite')) }, { t: 'bite', id: b.id, item: 'spicy' });
    b.send({ t: 'take', id: a.id });
    await b.wait('info', (m) => /one already/.test(m.message));
    assert.equal(c.room().players.get(a.id)!.goods!.left, 5);
    for (let i = 0; i < 5; i++) { a.send({ t: 'goods', act: 'bite' }); await sleep(520); }
    assert.equal(c.room().players.get(a.id)!.goods, undefined);
  } finally { c.close(); }
});

test('sunglasses are worn at once and again on the next visit, only by whoever bought them', async () => {
  const c = await campus(12);
  try {
    const a = await c.at('Asha', 'gayatri', 1);
    a.send({ t: 'look', look: { shades: 'shades' } });
    await a.wait('error', (m) => /unlocked/.test(m.message));
    a.send({ t: 'buy', item: 'shades' });
    await a.wait('look', (m) => m.look.shades === 'shades');
    a.ws.close();
    await sleep(80);
    const b = await player(c.port, 'Asha', 'campus', TOKEN(1));
    assert.equal(b.welcome.players.find((p) => p.id === b.id)!.look.shades, 'shades');
  } finally { c.close(); }
});

test('a poster follows the rules of the noticeboard', async () => {
  const c = await campus(12);
  try {
    const a = await c.at('Asha', 'gayatri', 1);
    a.send({ t: 'buy', item: 'poster', text: 'what a bitch' });
    await a.wait('error', (m) => m.code === 'words');
    a.send({ t: 'buy', item: 'poster', text: 'Drama club, Friday at five' });
    const up = await a.wait('notices', (m) => !!m.notices[0]!.poster).catch(() => a.wait('notices', (m) => !!m.notices[0]!.poster));
    assert.equal(up.notices[0]!.text, 'Drama club, Friday at five');
    a.send({ t: 'notice', text: 'and another' });
    await a.wait('error', (m) => m.code === 'rate');
    assert.equal(c.coins(a)!.coins, DAILY_COINS - ITEMS.poster.price);
  } finally { c.close(); }
});

test('coins: a hundred each day in India and some for challenges, once', () => {
  const p = new Profiles(), day = istStart(20_000), who = { name: 'Asha', hostel: 'BH-1' as const };
  assert.equal(p.purse('k', day + 1000).coins, DAILY_COINS);
  assert.equal(p.purse('k', day + 80_000_000).coins, DAILY_COINS);
  assert.equal(p.purse('k', day + 86_400_000).coins, 2 * DAILY_COINS);
  for (const feat of ['goal', 'lap', 'relic', 'match', 'win', 'race', 'fees'] as const) for (let i = 0; i < 15; i++) p.award('k', who, feat, day + 86_400_000);
  assert.equal(p.challengeCoins('k', day + 86_400_000), 3 * CHALLENGE_COINS);
  assert.equal(p.challengeCoins('k', day + 86_400_000), 0);
  assert.equal(p.purse('k', day + 86_400_000).coins, 2 * DAILY_COINS + 3 * CHALLENGE_COINS);
});

/** Blocks of ice and people who push them, 20 steps a second. */
function rink() {
  const ice = new Ice(), people = new Map<number, Pusher>(), told: { id: number; e: string }[] = [];
  let now = 0;
  const add = (id: number, x: number, z: number, yaw = 0) => { const p = { id, x, z, yaw, woods: false, riding: false }; people.set(id, p); return p; };
  const run = (ms: number, each: () => void = () => {}) => { for (const end = now + ms; now < end;) { now += 50; each(); told.push(...ice.tick(now, 0.05, people)); } };
  return { ice, people, told, add, run, give: (p: Pusher) => ice.give(p, now) };
}

test('a block is carried, put down, pushed by a friend so that it slides on, and melts after 90 seconds', () => {
  const r = rink(), s = fromShop(shopOf('dahi'), 0, 1.6), yaw = shopOf('dahi').yaw, a = r.add(1, s.x, s.z, yaw), b = r.add(2, s.x + 9, s.z + 9);
  r.give(a);
  r.run(200);
  assert.ok(Math.abs(Math.hypot(r.ice.blocks[0]!.x - a.x, r.ice.blocks[0]!.z - a.z) - 0.85) < 0.01);
  r.ice.down(1);
  const from = { ...r.ice.blocks[0]! };
  Object.assign(a, { x: a.x + 20 });
  Object.assign(b, { x: s.x - Math.sin(yaw) * 0.6, z: s.z - Math.cos(yaw) * 0.6 });
  r.run(700, () => { b.x += Math.sin(yaw) * 0.2; b.z += Math.cos(yaw) * 0.2; });
  const at = r.ice.blocks[0]!, pushed = Math.hypot(at.x - from.x, at.z - from.z);
  r.run(3_000);
  assert.ok(Math.hypot(at.x - from.x, at.z - from.z) > pushed + 2, 'it slides on by itself');
  r.run(MELT_MS - 4_000 - 200);
  assert.equal(r.ice.blocks.length, 1);
  r.run(400);
  assert.equal(r.ice.blocks.length, 0);
});

test('however people push, ice stays off the pitch, the race route and the walls; carried there, it stays behind', () => {
  const r = rink();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 60; n++) {
    r.ice.blocks = [];
    const near = n % 2 ? { x: PITCH.x, z: PITCH.z } : { x: ROUTE[n % ROUTE.length]![0], z: ROUTE[n % ROUTE.length]![1] };
    let x = 0, z = 0;
    do { const a = rnd() * 6.28, d = 6 + rnd() * 25; x = near.x + Math.cos(a) * d; z = near.z + Math.sin(a) * d; } while (!iceCanLie(x, z));
    const p = r.add(1, x, z), to = Math.atan2(near.x - x, near.z - z), step = 0.2 + rnd() * 0.35;
    p.yaw = to;
    r.give(p);
    if (n % 3) r.ice.down(1);
    r.run(4_000, () => { p.x += Math.sin(to) * step; p.z += Math.cos(to) * step; for (const b of r.ice.blocks) if (!b.by) assert.ok(!iceBanned(b.x, b.z) && !isBlocked(b.x, b.z, 0, 0.5)); });
    if (!(n % 3)) assert.equal(r.ice.carriedBy(1), undefined, 'let go at the edge');
  }
});

test('there are never more than six blocks, counting those being lifted', async () => {
  const c = await campus(12);
  try {
    const a = await c.at('Asha', 'dahi', 1), room = c.room(), me = room.players.get(a.id)!;
    for (let i = 0; i < MOST_BLOCKS - 1; i++) { room.ice.give(me, performance.now()); room.ice.down(me.id); }
    const b = await c.at('Bina', 'dahi', 2);
    a.send({ t: 'buy', item: 'block' });
    await a.wait('counter', (m) => m.line.length === 1);
    b.send({ t: 'buy', item: 'block' });
    await b.wait('info', (m) => /6 ice blocks/.test(m.message));
    for (const s of SHOPS) assert.ok(iceCanLie(fromShop(s, 0, 1.2).x, fromShop(s, 0, 1.2).z), `${s.name}: a block can be put down in front`);
    await a.wait('goods', got('block')).catch(() => a.wait('goods', got('block')));
    // With both arms full nobody sprints: the server pulls them back.
    const seq = a.at.seq, x = a.at.x;
    for (let i = 0; i < 12; i++) { a.at.x += 0.5; a.send({ t: 'move', ...a.at, yaw: 0, anim: 2 }); await sleep(50); }
    await a.wait('correct', (m) => m.seq > seq);
    assert.ok(me.x < x + 5);
  } finally { c.close(); }
});
