import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { BRAND_USES, CAMP, CAMP_SAFE, LOOP, WOODS_WALK, campDistance, mayScare } from '@iter/shared';
import { Camp } from '../src/camp.ts';
import { DEN, HUNT, HunterDirector, type HuntOut, type Hunter, type Prey } from '../src/hunter.ts';
import { startServer } from '../src/index.ts';
import { clear, findPath, mayStand } from '../src/nav.ts';
import { player } from './player.ts';

const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
/** Deep in the woods, and out of the bear's hearing. */
const DEEP = LOOP.map(([x, z]) => ({ x, z })).filter((p) => far(p, DEN) > 48).sort((a, b) => far(b, CAMP) - far(a, CAMP))[0]!;
const prey = (id: number, more: Partial<Prey> = {}): Prey => ({ id, ...DEEP, gaze: 0, lantern: true, calm: false, speed: 0, torch: false, busy: false, ...more });
const DT = 0.05;
interface World { d: HunterDirector; all: Prey[]; now: number; out: HuntOut[] }
const world = (seed: number, ...all: Prey[]): World => ({ d: new HunterDirector(dice(seed)), all, now: 0, out: [] });
/** Lets time pass until `stop` says so. Returns whether it ever did. */
function pass(w: World, seconds: number, stop: () => boolean = () => false, lanterns: { x: number; z: number }[] = [], taken = false, each = () => {}) {
  for (const end = w.now + seconds * 1000; w.now < end; w.now += DT * 1000) {
    w.out.push(...w.d.tick(w.now, DT, w.all, lanterns, taken));
    each();
    if (stop()) return true;
  }
  return false;
}
const stage = (w: World, s: Hunter['stage'], seconds = 900, lanterns: { x: number; z: number }[] = []) => assert.ok(pass(w, seconds, () => w.d.hunter?.stage === s, lanterns), `never came to ${s}`);
const count = (w: World, e: HuntOut['e']) => w.out.filter((o) => o.e === e).length;

describe('hunters', { concurrency: true }, () => {
  test('paths: from the gate to everywhere on the loop, and never through anything', () => {
    const from = { x: LOOP[0]![0], z: LOOP[0]![1] };
    for (let i = 5; i < LOOP.length; i += 5) {
      const to = { x: LOOP[i]![0], z: LOOP[i]![1] };
      if (!mayStand(to.x, to.z) || !mayStand(from.x, from.z)) continue;
      const path = findPath(from, to);
      assert.ok(path, `no way to ${to.x} ${to.z}`);
      path.forEach((p, k) => { assert.ok(mayStand(p.x, p.z)); if (k) assert.ok(clear(path[k - 1]!, p)); });
    }
    assert.ok(!mayStand(CAMP.x, CAMP.z), 'never in the camp');
  });

  test('a werewolf: quiet first, a howl, then 20 to 30 s of stalking unseen and far, then the hunt, then caught, then mercy', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed, prey(1));
      stage(w, 'warn');
      assert.ok(w.now >= HUNT.quiet && count(w, 'howl') === 1 && !w.d.row(w.now), 'heard, not seen');
      stage(w, 'stalk', 60);
      const h = w.d.hunter!, began = w.now;
      assert.ok(far(h, w.all[0]!) >= HUNT.least, 'too near');
      pass(w, 60, () => w.d.hunter?.stage !== 'stalk', [], false, () => assert.ok(!w.d.hunter || (far(w.d.hunter, w.all[0]!) >= HUNT.least - 0.5 && mayStand(w.d.hunter.x, w.d.hunter.z))));
      const took = w.now - began;
      assert.ok(took >= HUNT.stalk[0] - 100 && took <= HUNT.stalk[1] + 100, `stalked ${took}`);
      assert.equal(count(w, 'chase'), 1);
      assert.ok(pass(w, 45, () => count(w, 'woken') === 1), 'someone who stands still is caught');
      const caught = w.now;
      assert.ok(!pass(w, HUNT.mercy / 1000 - 1, () => !!w.d.hunter), 'mercy');
      assert.ok(w.now - caught >= HUNT.mercy - 1100);
    }
  });

  test('nobody calm, busy, at the camp or already watched is ever hunted', () => {
    const none = (p: Prey, taken = false) => { const w = world(3, p); pass(w, 900, undefined, [], taken); assert.deepEqual([w.out.length, w.d.hunter], [0, null]); };
    none(prey(1, { calm: true }));
    none(prey(1, { busy: true }));
    none(prey(1, { x: CAMP.x, z: CAMP.z }));
    none(prey(1), true);
    // Opening a menu, going calm or leaving in the middle of it ends it.
    for (const change of [{ busy: true }, { calm: true }]) { const w = world(4, prey(1)); stage(w, 'chase'); Object.assign(w.all[0]!, change); pass(w, 30); assert.equal(count(w, 'woken'), 0); }
    const w = world(4, prey(1)); stage(w, 'chase'); w.all = []; pass(w, 30); assert.equal(count(w, 'woken'), 0); assert.equal(w.d.hunter, null);
  });

  test('the camp is safe: it stops at the edge, looks, and goes', () => {
    const w = world(5, prey(1));
    stage(w, 'chase');
    Object.assign(w.all[0]!, { x: CAMP.x + 20, z: CAMP.z });
    pass(w, 40, () => !w.d.hunter, [], false, () => assert.ok(!w.d.hunter || campDistance(w.d.hunter.x, w.d.hunter.z) > CAMP_SAFE));
    assert.deepEqual([count(w, 'survived'), count(w, 'woken'), w.d.hunter], [1, 0, null]);
  });

  test('a torch drives it back, three times and no more', () => {
    const w = world(6, prey(1, { torch: true })), fire = new Camp();
    fire.act({ id: 1, x: CAMP.x + 2, z: CAMP.z }, 'brand', 0, 0);
    assert.ok(fire.brand(1), 'taken from the fire');
    stage(w, 'chase');
    const had = () => count(w, 'flinch');
    let seen = 0;
    pass(w, 60, () => count(w, 'woken') + count(w, 'survived') > 0, [], false, () => {
      const p = w.all[0]!, h = w.d.hunter;
      if (h) p.gaze = Math.atan2(h.x - p.x, h.z - p.z);
      while (seen < had()) { seen++; fire.flared(1); }
      p.torch = fire.brand(1);
    });
    assert.equal(had(), BRAND_USES);
    assert.ok(!fire.brand(1), 'burnt out');
  });

  test('a lit lantern holds it off for 12 s, then not again for a minute', () => {
    const w = world(7, prey(1)), lamp = [{ x: DEEP.x + 1, z: DEEP.z }];
    stage(w, 'hold', 900, lamp);
    const from = w.now;
    pass(w, 30, () => w.d.hunter?.stage !== 'hold', lamp, false, () => assert.equal(count(w, 'woken'), 0));
    assert.ok(Math.abs(w.now - from - HUNT.glow) < 300, `held ${w.now - from}`);
    pass(w, 30, () => count(w, 'woken') > 0, lamp, false, () => assert.notEqual(w.d.hunter?.stage, 'hold'));
  });

  test('three together make it wait longer', () => {
    const wait = (n: number) => { const w = world(8, ...Array.from({ length: n }, (_, i) => prey(i + 1, { x: DEEP.x + i * 0.5 }))); stage(w, 'stalk'); const at = w.now; pass(w, 90, () => w.d.hunter?.stage !== 'stalk'); return w.now - at; };
    assert.ok(wait(3) > HUNT.stalk[0] * HUNT.packStalk - 100);
    assert.ok(wait(2) <= HUNT.stalk[1] + 100);
  });

  test('a runner who never slips is faster than it', () => { assert.ok(HUNT.speed < 5); });

  /** Comes to the bear from outside its hearing. */
  const meet = (seed: number) => {
    const spot = [...Array(48).keys()].map((i) => ({ x: DEN.x + Math.sin(i / 7.6) * 30, z: DEN.z + Math.cos(i / 7.6) * 30 })).find((p) => mayStand(p.x, p.z) && mayScare(p.x, p.z) && findPath(p, DEN))!;
    const w = world(seed, prey(1, spot));
    stage(w, 'rest', 200);
    const p = w.all[0]!, step = (to: { x: number; z: number }, speed: number) => {
      const next = findPath(p, to)?.find((q) => far(q, p) > 0.3) ?? to, l = far(p, next), k = Math.min(1, (speed * DT) / (l || 1));
      Object.assign(p, { x: p.x + (next.x - p.x) * k, z: p.z + (next.z - p.z) * k, speed, gaze: Math.atan2(next.x - p.x, next.z - p.z) });
    };
    const home = () => { const h = w.d.hunter; assert.ok(!h || far(h, DEN) < 14.5, 'left its ground'); };
    assert.ok(pass(w, 90, () => w.d.hunter?.stage === 'roar', [], false, () => { step(w.d.hunter ?? DEN, WOODS_WALK); home(); }), 'never roared');
    return { w, p, step, home, spot };
  };
  test('the bear roars first and lets go of anyone who walks away', () => {
    const { w, step, home, spot } = meet(9);
    pass(w, 30, () => w.d.hunter?.stage === 'home' || w.d.hunter?.stage === 'turn', [], false, () => { step(spot, WOODS_WALK); home(); });
    assert.deepEqual([count(w, 'chase'), count(w, 'woken')], [0, 0]);
  });
  test('the bear bluffs before it means it, and torches do not matter', () => {
    const { w, p, step, home } = meet(10), seen = new Set<string>();
    p.torch = true;
    pass(w, 60, () => count(w, 'woken') > 0, [], false, () => { const h = w.d.hunter; if (h) { seen.add(`${h.stage}`); if (far(h, p) > 3) step(h, h.stage === 'watch' ? WOODS_WALK : 0); } home(); });
    assert.equal(count(w, 'flinch'), 0);
    assert.equal(count(w, 'woken'), 1);
    assert.ok(seen.has('charge') && (seen.has('bluff') || seen.has('roar')), [...seen].join());
  });
});

test('on the server: calm players hear nothing of it, getting to the camp counts once, being caught wakes you at the gate', async () => {
  const { port, rooms, close } = await startServer({ openGate: true, port: 0, profilesFile: join(mkdtempSync(join(tmpdir(), 'iter-')), 'p.json') });
  try {
    const main = 'campus', a = await player(port, 'Brave', main, 'a'.repeat(32)), b = await player(port, 'Calm', main, 'b'.repeat(32)), room = rooms.get(main)!;
    a.send({ t: 'calm', on: false });
    await Promise.all([a.enter(), b.enter()]);
    room.fear.tick = () => [];
    const p = [...room.players.values()].find((q) => q.name === 'Brave')!, hunt = room.hunt;
    const chase = () => { hunt.hunter = { kind: 'werewolf', stage: 'chase', since: 0, until: 0, x: DEEP.x + 9, z: DEEP.z, yaw: 0, move: 'run', moveAt: performance.now(), target: p.id, end: Infinity, restUntil: Infinity, shown: true }; };
    p.speed = 0;
    Object.assign(p, DEEP);
    chase();
    await a.wait('wild', (m) => !!m.hunter);
    assert.ok(!b.log.some((m) => m.t === 'wild' && m.hunter) && !b.log.some((m) => m.t === 'hunt'));
    Object.assign(p, { x: CAMP.x + 20, z: CAMP.z });
    await a.wait('hunt', (m) => m.e === 'survived');
    const { progress } = await a.wait('progress', (m) => m.progress.hunts === 1);
    assert.equal(progress.hunts, 1);
    Object.assign(p, DEEP);
    chase();
    Object.assign(hunt.hunter!, { x: DEEP.x + 1 });
    await a.wait('woken');
    await a.wait('correct', (m) => m.x < 1000 && m.seq > 2);
  } finally { close(); }
});
