import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { HALL, LANES, PLACES, SLIP_DESK, STAMP_MS, XP, academicSession, fromHall, placeAt } from '@iter/shared';
import { COME_ROUND_MS, FeeHall, IDLE_MS, type Fee, type Payer } from '../src/fees.ts';
import { startServer } from '../src/index.ts';
import { Profiles } from '../src/profiles.ts';
import { player, sleep } from './player.ts';

/** A hall whose players walk to their place at once, unless they are in `stay`. Ticks every 100 ms. */
function hall() {
  const h = new FeeHall(), people = new Map<number, Payer>(), heard: { id: number; e: Fee; at: number }[] = [], stay = new Set<number>();
  let now = 0;
  const put = (id: number, u: number, v: number) => Object.assign(people.get(id)!, fromHall(u, v));
  const add = (id: number, card = 'college') => { people.set(id, { id, x: 0, z: 0, woods: false, pass: { card } }); put(id, SLIP_DESK.u, SLIP_DESK.v); return people.get(id)!; };
  const act = (id: number, a: Parameters<FeeHall['act']>[1]) => h.act(people.get(id)!, a, now);
  const run = (ms: number, each: () => void = () => {}) => {
    for (const end = now + ms; now < end;) {
      now += 100;
      heard.push(...h.tick(now, people).map((o) => ({ ...o, at: now })));
      h.lines.forEach((l, lane) => l.forEach((m, n) => { if (people.has(m.id) && !stay.has(m.id)) { const p = placeAt(lane, n); put(m.id, p.u, p.v); } }));
      each();
    }
  };
  const where = (id: number) => h.lines.map((l) => l.findIndex((m) => m.id === id)).find((n) => n >= 0) ?? -1;
  return { h, people, heard, stay, put, add, act, run, where, now: () => now };
}

test('slip, line, counter, receipt; the regulars make room and nobody passes a player', () => {
  const t = hall();
  t.add(1);
  t.run(100);
  assert.equal(t.h.lines.flat().length, 9, 'regulars are waiting');
  assert.equal(t.act(1, 'join'), 'no-slip');
  assert.equal(t.act(1, 'slip'), 'slip');
  assert.equal(t.act(1, 'join'), 'joined');
  assert.equal(t.where(1), 2, 'in front of the third regular');
  let was = 2;
  t.run(20_000, () => { const n = t.where(1); assert.ok(n <= was); was = n; if (n === 0) t.act(1, 'pay'); });
  assert.deepEqual(t.heard.map((o) => o.e), ['receipt']);
  assert.ok(t.heard[0]!.at < 20_000);
  assert.equal(t.act(1, 'join'), 'no-slip', 'the slip is used up');
});

test('six to ten regulars keep the lines alive while no player waits', () => {
  const t = hall();
  t.add(1);
  t.run(90_000, () => { const n = t.h.lines.flat().length; assert.ok(n >= 6 && n <= 10, `${n} at ${t.now()}`); });
});

test('leaving the line keeps the slip, so joining again works', () => {
  const t = hall();
  t.add(1);
  t.run(200);
  t.act(1, 'slip');
  assert.equal(t.act(1, 'join'), 'joined');
  assert.equal(t.act(1, 'leave'), 'gone');
  assert.equal(t.act(1, 'join'), 'joined');
});

test('visitors are told that only students pay', () => {
  const t = hall();
  t.add(1, 'visitor');
  t.run(100);
  assert.equal(t.act(1, 'slip'), 'visitor');
});

test('idling at the counter, walking away and leaving the game all free the place', () => {
  const t = hall();
  for (const id of [1, 2, 3]) { t.add(id); }
  t.run(100);
  for (const id of [1, 2, 3]) { t.act(id, 'slip'); t.act(id, 'join'); }
  t.run(3_000);
  t.stay.add(2);
  t.put(2, -6, 2);
  t.people.delete(3);
  t.run(5_000);
  assert.deepEqual([t.where(2), t.where(3)], [-1, -1]);
  let front = 0;
  t.run(35_000, () => { if (t.where(1) === 0) front ||= t.now(); });
  assert.deepEqual(t.heard.map((o) => [o.id, o.e]), [[2, 'gone'], [1, 'late']]);
  assert.ok(t.heard[1]!.at - front <= IDLE_MS + 200);
});

test('whoever cuts in goes to the back, by walking ahead or by pushing up to the counter', () => {
  const t = hall();
  t.add(1); t.add(2);
  t.run(100);
  t.act(1, 'slip'); t.act(1, 'join'); t.act(2, 'slip');
  t.stay.add(1);
  t.put(1, LANES[t.h.lines.findIndex((l) => l.some((m) => m.id === 1))]!, 7.9);
  const behind = t.h.lines.find((l) => l.some((m) => m.id === 1))!.length - 1;
  t.run(1_000);
  assert.deepEqual(t.heard.map((o) => o.e), ['cut']);
  assert.equal(t.where(1), behind);
  t.put(2, LANES[1], 7.9);
  assert.equal(t.act(2, 'pay'), 'cut');
  assert.ok(t.where(2) > 0);
});

test('fifteen players, some gone and some asleep at the counter: nobody waits more than 45 seconds', () => {
  const t = hall(), joined = new Map<number, number>(), done = new Map<number, number>();
  for (let id = 1; id <= 15; id++) t.add(id);
  t.run(100);
  for (let id = 1; id <= 15; id++) { t.act(id, 'slip'); assert.equal(t.act(id, 'join'), 'joined'); joined.set(id, t.now()); }
  assert.deepEqual(t.h.lines.map((l) => l.filter((m) => m.id > 0).length), [5, 5, 5]);
  t.run(60_000, () => {
    if (t.now() === 5_000) t.people.delete(7);
    for (let id = 1; id <= 15; id++) if (id % 4 && t.people.has(id) && t.where(id) === 0) t.act(id, 'pay'); // every fourth never presses anything
    for (const o of t.heard) if (o.e === 'receipt') done.set(o.id, o.at);
    for (const l of t.h.lines) assert.ok(l.length <= PLACES);
  });
  for (const [id, at] of done) assert.ok(at - joined.get(id)! <= COME_ROUND_MS + STAMP_MS + 100, `${id} waited ${at - joined.get(id)!}`);
  assert.ok([...Array(15).keys()].map((n) => n + 1).filter((id) => id % 4 && id !== 7).every((id) => done.has(id)));
});

test('XP comes once in an academic session, and the receipt outlives a restart', () => {
  const f = join(mkdtempSync(join(tmpdir(), 'iter-fees-')), 'p.json'), p = new Profiles(f), who = { name: 'Asha', hostel: 'BH-1' } as const;
  const dec = Date.UTC(2026, 11, 25), day = 86_400_000;
  assert.equal(academicSession(dec), '2026-27');
  assert.equal(academicSession(Date.UTC(2027, 5, 30, 18, 29)), '2026-27');
  assert.equal(academicSession(Date.UTC(2027, 5, 30, 18, 30)), '2027-28');
  p.award('k', who, 'fees', dec);
  assert.equal(p.progress('k', dec).xp, XP.fees);
  p.award('k', who, 'fees', dec + day);
  assert.equal(p.progress('k', dec).xp, XP.fees, 'a second copy is worth nothing');
  p.flush();
  const again = new Profiles(f);
  assert.equal(again.join('k', who, dec).fees, true);
  assert.equal(again.join('k', who, Date.UTC(2027, 7, 1)).fees, false);
  again.award('k', who, 'fees', Date.UTC(2027, 7, 1));
  assert.equal(again.progress('k', dec).xp, 2 * XP.fees);
});

test('on a real server: fifteen players join, some leave or drop out mid-line, and the rest are paid', async () => {
  const s = await startServer({ port: 0, openGate: true });
  try {
    const door = fromHall((HALL.door.u0 + HALL.door.u1) / 2, -2), desk = fromHall(SLIP_DESK.u + 0.4, SLIP_DESK.v);
    const people = await Promise.all(Array.from({ length: 15 }, (_, i) => player(s.port, `Guest ${i + 1}`, 'fees')));
    const room = s.rooms.get('fees')!;
    // Set down in the hall: the walk there is tested by the flood fill.
    await Promise.all(people.map(async (p, i) => {
      const at = room.players.get(p.id)!;
      Object.assign(at, i ? desk : door);
      Object.assign(p.at, i ? desk : door);
      if (!i) { const inside = fromHall((HALL.door.u0 + HALL.door.u1) / 2, 2); await p.go(inside.x, inside.z); await p.go(desk.x, desk.z); assert.ok(!p.log.some((m) => m.t === 'correct'), 'walks in through the door'); }
      p.send({ t: 'fees', act: 'slip' });
      await p.wait('fee', (m) => m.e === 'slip');
      p.send({ t: 'fees', act: 'join' });
      await p.wait('fee', (m) => m.e === 'joined');
    }));
    const place = (id: number) => { for (const [lane, l] of room.fees.lines.entries()) { const n = l.findIndex((m) => m.id === id); if (n >= 0) return { lane, n }; } return undefined; };
    people[3]!.send({ t: 'fees', act: 'leave' });
    setTimeout(() => people[5]!.ws.terminate(), 1_000);
    const rest = people.filter((_, i) => i !== 3 && i !== 5), t0 = Date.now();
    while (Date.now() - t0 < 48_000 && rest.some((p) => !p.log.some((m) => m.t === 'fee' && m.e === 'receipt'))) {
      for (const p of rest) {
        const at = place(p.id);
        if (!at) continue;
        const { u, v } = placeAt(at.lane, at.n);
        Object.assign(room.players.get(p.id)!, fromHall(u, v));
        if (!at.n) p.send({ t: 'fees', act: 'pay' });
      }
      await sleep(100);
    }
    assert.ok(rest.every((p) => p.log.some((m) => m.t === 'fee' && m.e === 'receipt')));
    assert.ok(Date.now() - t0 <= 46_000);
    assert.ok(rest[0]!.log.filter((m) => m.t === 'paid').length >= 12, 'everyone hears who has paid');
    assert.deepEqual([place(people[3]!.id), place(people[5]!.id)], [undefined, undefined]);
  } finally { s.close(); }
});
