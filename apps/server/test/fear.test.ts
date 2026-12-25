import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BEASTS, CAMP, LANTERN_SPOTS, LIGHT_MS, LOOP, MOOD, OFF_PATH, SCARES, WOODS_GATE, WOODS_WALK, inWoods, isBlocked, lineDistance, mayScare, pathDistance, woodsHeight, type Scare } from '@iter/shared';
import { FEAR, FearDirector, type FearOut, type Guest, type Phase } from '../src/fear.ts';
import { LightTheWay } from '../src/lightTheWay.ts';
import { Profiles } from '../src/profiles.ts';
import { Wildlife } from '../src/wildlife.ts';

/** Same numbers every time. */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const guest = (id: number, more: Partial<Guest> = {}): Guest => ({ id, x: WOODS_GATE.x + 6, z: WOODS_GATE.z, gaze: 0, lantern: true, calm: false, ...more });
const DT = 0.1;
/** Walks the loop at a walk, looking where they go, and collects what happens. */
function walk(d: FearDirector, walkers: Guest[], minutes: number, each: (now: number, out: FearOut[]) => void = () => {}, turnRound = false) {
  let i = 0, along = 0;
  for (let now = 0; now < minutes * 60_000; now += DT * 1000) {
    const [ax, az] = LOOP[i % (LOOP.length - 1)]!, [bx, bz] = LOOP[(i % (LOOP.length - 1)) + 1]!, l = Math.hypot(bx - ax, bz - az);
    walkers.forEach((w, n) => Object.assign(w, { x: ax + ((bx - ax) * along) / l + n * 0.6, z: az + ((bz - az) * along) / l, gaze: Math.atan2(bx - ax, bz - az) + (turnRound && Math.floor(now / 6000) % 3 === 0 ? Math.PI : 0) }));
    along += WOODS_WALK * DT;
    if (along >= l) { along = 0; i++; }
    each(now, d.tick(now, DT, walkers));
  }
}

describe('fear director', { concurrency: true }, () => {
  test('timing: nothing for 90 s, 25 s between events, 2 minutes of relief, and no repeats before all are used', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const d = new FearDirector(dice(seed)), g = guest(1), had: Scare[] = [];
      d.herdNear = () => true;
      let last = -Infinity, relief = -Infinity, was: Phase = 'calm', peaks = 0, most = 0, hadClose = false;
      walk(d, [g], 25, (now, out) => {
        const v = d.visit(1);
        if (out.some((o) => o.e === 'woken')) { last = -Infinity; relief = -Infinity; had.length = 0; peaks++; } // being caught ends a peak too
        if (!v) return;
        const isClose = !!d.watcher?.close, events = out.filter((o) => o.e === 'scare');
        if (isClose && !hadClose) { events.push({ e: 'scare', kind: 'shape', to: [1], x: 0, z: 0 }); }
        else for (const o of events) had.push(o.kind);
        hadClose = isClose;
        for (const o of events) {
          assert.ok(now - v.since >= FEAR.quiet, `event ${now - v.since} ms into the visit`);
          assert.ok(now - last >= FEAR.gap - 1, `seed ${seed}: ${o.e === 'scare' && o.kind} only ${now - last} ms after the one before`);
          assert.ok(now - relief >= FEAR.relief - 1 || relief === -Infinity, 'an event during relief');
          last = now;
        }
        if (v.phase === 'relief' && was !== 'relief') { relief = now; peaks++; }
        was = v.phase;
        const first = had.slice(0, Object.keys(SCARES).length);
        assert.equal(new Set(first).size, first.length, `repeated too early: ${first.join()}`);
        most = Math.max(most, had.length);
      }, true);
      assert.ok(peaks >= 2, 'the peak is reached');
      assert.ok(most >= 4, 'hardly anything happens');
    }
  });

  test('one close moment at most in a visit', () => {
    const d = new FearDirector(dice(5)), g = guest(1);
    let close = 0, was = false, visit = 0;
    walk(d, [g], 40, () => { const v = d.visit(1); if (v && v.since !== visit) { visit = v.since; close = 0; } const c = !!d.watcher?.close; if (c && !was) close++; was = c; assert.ok(close <= 1); });
  });

  test('nothing ever happens in calm mode, or to an empty wood', () => {
    const d = new FearDirector(dice(2)), g = guest(1, { calm: true });
    walk(d, [g], 30, (_, out) => { assert.equal(out.length, 0); assert.equal(d.watcher, null); });
    assert.deepEqual(d.tick(1e9, DT, []), []);
  });

  test('switching to calm in the middle of a chase sends the Watcher away at once', () => {
    const d = new FearDirector(dice(3)), g = guest(1);
    d.tick(0, DT, [g]);
    d.watcher = { x: g.x + 12, z: g.z - 10, yaw: 0, target: 1, close: true, until: 1e9, seen: false };
    d.tick(100, DT, [{ ...g, calm: true }]);
    assert.equal(d.watcher, null);
  });

  test('the Watcher never blocks the path, only moves unseen, keeps its distance in a glimpse, and wakes whom it reaches', () => {
    let glimpses = 0, chases = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const d = new FearDirector(dice(seed)), g = guest(1);
      let was: { x: number; z: number; close: boolean } | null = null;
      walk(d, [g], 12, () => {
        const w = d.watcher;
        if (w) {
          assert.ok(pathDistance(w.x, w.z) >= OFF_PATH && inWoods(w.x) && !isBlocked(w.x, w.z, woodsHeight(w.x, w.z), 0.3), 'it stands somewhere it must not');
          if (!was) { if (w.close) chases++; else { glimpses++; assert.ok(Math.hypot(w.x - g.x, w.z - g.z) > FEAR.far - 0.5); } }
          if (was && (was.x !== w.x || was.z !== w.z)) { assert.ok(w.close); assert.ok(!d.watched(was, [g]) && !d.watched(w, [g]), 'it moved while someone looked'); }
        }
        was = w && { x: w.x, z: w.z, close: w.close };
      });
    }
    assert.ok(glimpses > 5 && chases > 10, `${glimpses} glimpses, ${chases} close moments`);
    // Someone who stops and never looks round is reached.
    let reached = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const d = new FearDirector(dice(seed)), [x, z] = LOOP[250]!, g = guest(1, { x, z });
      for (let now = 0; now < 900_000 && !reached; now += 100) reached += d.tick(now, DT, [g]).filter((o) => o.e === 'woken').length;
    }
    assert.ok(reached > 0, 'it never reaches anyone');
  });

  test('friends share the shared ones, and someone who joins or leaves halfway breaks nothing', () => {
    const d = new FearDirector(dice(9)), a = guest(1), b = guest(2), c = guest(3);
    let shared = 0;
    walk(d, [a, b], 6, (_, out) => { for (const o of out) if (o.e === 'scare') { if (SCARES[o.kind]) { shared++; assert.deepEqual([...o.to].sort(), [1, 2]); } else assert.equal(o.to.length, 1); } });
    assert.ok(shared > 0);
    const now = 6 * 60_000;
    d.tick(now, DT, [a, b, c]);
    for (let t = now; t < now + FEAR.quiet - 200; t += 100) for (const o of d.tick(t, DT, [a, b, c])) assert.ok(o.e === 'woken' || !o.to.includes(3), 'a newcomer has 90 quiet seconds');
    d.tick(now + 1e5, DT, [c]);
    assert.equal(d.visit(1), undefined);
  });
});

describe('Light the Way', { concurrency: true }, () => {
  test('the places can be reached from the path, and there are enough of them', () => {
    assert.equal(LANTERN_SPOTS.length, 5);
    for (const part of LANTERN_SPOTS) {
      assert.ok(part.length >= 4, `only ${part.length} places in one stretch`);
      for (const { x, z } of part) {
        assert.ok(!isBlocked(x, z, 0) && lineDistance(x, z, LOOP) < 3.2 && lineDistance(x, z, LOOP) > 1.6);
        const near = LOOP.reduce((m, p) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(m[0] - x, m[1] - z) ? p : m));
        for (let k = 0; k <= 1; k += 0.1) assert.ok(!isBlocked(near[0] + (x - near[0]) * k * 0.6, near[1] + (z - near[1]) * k * 0.6, 0), 'something stands between the path and the lantern');
      }
    }
  });
  const light = (q: LightTheWay, from: number, people: () => { id: number; x: number; z: number }[], ms: number) => { let won; const lit: number[] = []; for (let t = 0; t < ms; t += 50) { const r = q.tick(from + t, 0.05, people()); won ??= r.won; lit.push(...r.lit); } return { won, lit }; };
  test('4 seconds alone, 2 with a friend, nothing while moving; leaving halfway keeps what is lit', () => {
    const q = new LightTheWay(dice(4)), a = { id: 1, x: 1920, z: 30 }, b = { id: 2, x: 1920, z: 30 };
    q.tick(0, 0.05, [a]);
    const [l0, l1, l2] = q.lanterns;
    Object.assign(a, { x: l0!.x, z: l0!.z });
    assert.equal(light(q, 0, () => [a], LIGHT_MS - 200).lit.length, 0);
    assert.deepEqual(light(q, 4000, () => [a], 500).lit, [1]);
    let n = 0;
    assert.equal(light(q, 5000, () => [{ ...a, x: l1!.x + (n++ % 2) * 0.3, z: l1!.z }], 9000).lit.length, 0, 'lit while walking about');
    Object.assign(a, { x: l1!.x, z: l1!.z }); Object.assign(b, { x: l1!.x + 1, z: l1!.z });
    assert.equal(light(q, 20_000, () => [a, b], LIGHT_MS / 2 - 200).lit.length, 0);
    assert.deepEqual(light(q, 22_000, () => [a, b], 400).lit.sort(), [1, 2]);
    assert.equal(light(q, 30_000, () => [{ ...b, x: l2!.x, z: l2!.z }], 4300).lit.length, 1, 'the one who stays goes on');
    assert.equal(q.lit, 3);
    let won;
    for (const l of q.lanterns.slice(3)) won = light(q, 40_000, () => [{ ...b, x: l.x, z: l.z }], 4300).won ?? won;
    assert.ok(won?.group && won.ms > 40_000);
    const before = JSON.stringify(q.lanterns.map((l) => [l.x, l.z]));
    q.tick(60_000, 0.05, []);
    q.tick(61_000, 0.05, [a]);
    assert.equal(q.lit, 0);
    assert.notEqual(JSON.stringify(q.lanterns.map((l) => [l.x, l.z])), before, 'new places every visit');
  });
  test('40 XP once a day, best times kept apart, and Survivor until midnight', () => {
    const p = new Profiles(), who = { name: 'Asha', hostel: 'BH-1' as const }, noon = Date.UTC(2026, 0, 5, 6, 30), key = 'k';
    p.award(key, who, 'light', noon); assert.equal(p.lit(key, 300_000, false), true);
    p.award(key, who, 'light', noon + 60_000); assert.equal(p.lit(key, 200_000, true), false);
    assert.equal(p.progress(key, noon).xp, 40);
    assert.deepEqual([p.board(noon).solo[0]!.ms, p.board(noon).group[0]!.ms], [300_000, 200_000]);
    assert.ok(p.join(key, who, noon).survivor);
    assert.equal(p.join(key, who, noon + 12 * 3_600_000).survivor, undefined);
    p.award(key, who, 'light', noon + 86_400_000);
    assert.equal(p.progress(key, noon).xp, 80);
  });
});

describe('animals of the woods', { concurrency: true }, () => {
  test('for half an hour nobody walks through a trunk, off the edge or into someone, and each kind is seen', () => {
    const w = new Wildlife(dice(7)), seen = new Set<string>(), p = { x: 0, z: 0, gaze: 0, speed: WOODS_WALK };
    let i = 0, near = Infinity;
    for (let now = 0; now < 1_800_000; now += 50) {
      const [x, z] = LOOP[Math.floor(i) % LOOP.length]!, [nx, nz] = LOOP[(Math.floor(i) + 1) % LOOP.length]!;
      Object.assign(p, { x, z, gaze: Math.atan2(nx - x, nz - z) });
      i += (WOODS_WALK * 0.05) / 1.5;
      const was = w.animals.map((a) => [a.x, a.z, a.mood] as const);
      w.tick(now, 0.05, [p]);
      w.animals.forEach((a, n) => {
        const k = BEASTS[n]!, moved = Math.hypot(a.x - was[n]![0], a.z - was[n]![1]);
        if (was[n]![2] !== MOOD.away) assert.ok(moved <= 9 * 0.05 + 1e-6, `${k} jumped ${moved}`);
        if (k === 'stag' || k === 'doe' || (k === 'fox' && a.mood !== MOOD.away)) {
          assert.ok(!isBlocked(a.x, a.z, a.y, 0.3), `${k} stands in something`);
          near = Math.min(near, Math.hypot(a.x - p.x, a.z - p.z));
        }
        seen.add(`${k} ${a.mood}`);
      });
    }
    for (const s of ['stag 0', 'stag 1', 'doe 2', 'doe 3', 'fox 2', 'fox 3', 'fox 5', 'owl 4', 'owl 2', 'bats 4']) assert.ok(seen.has(s), `never saw ${s}`);
    assert.ok(near > 2, `an animal came within ${near} m`);
    w.hush(2_000_000);
    for (let now = 1_803_000; now < 1_990_000; now += 50) { w.tick(now, 0.05, []); assert.ok(w.animals.every((a) => a.kind !== 'owl' || a.mood !== MOOD.call || now < 1_806_000)); }
  });
});

describe('the camp is safe', () => {
  test('nothing frightening happens within 25 m of the fire, to anyone there or from there', () => {
    let events = 0;
    for (let seed = 1; seed <= 15; seed++) {
      const d = new FearDirector(dice(seed)), a = guest(1), b = guest(2);
      d.herdNear = () => true;
      let i = 0;
      // One stays by the fire, and the other walks round the edge of the safe ring, in and out.
      for (let now = 0; now < 900_000; now += 100, i++) {
        const r = 25 + 14 * Math.sin(i / 400), w = i / 900;
        Object.assign(a, { x: CAMP.x + 3, z: CAMP.z, gaze: i / 300 });
        Object.assign(b, { x: CAMP.x + Math.sin(w) * r, z: CAMP.z + Math.cos(w) * r, gaze: i / 200 });
        for (const o of d.tick(now, DT, [a, b])) {
          if (o.e === 'woken') assert.ok(o.id === 2 && mayScare(b.x, b.z));
          else { assert.ok(!o.to.includes(1), 'someone at the fire was scared'); assert.ok(mayScare(b.x, b.z)); if (o.e === 'scare') { events++; assert.ok(mayScare(o.x, o.z), `${o.kind} inside the ring`); } }
        }
        if (d.watcher) assert.ok(mayScare(d.watcher.x, d.watcher.z) && d.watcher.target === 2);
      }
    }
    assert.ok(events > 15, `only ${events} events outside the ring, so this proved nothing`);
  });
});
