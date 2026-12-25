import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUS, BUSES, BUS_EDGE, BUS_TIMES, busAt, busPath, busPose, busSigns, boarding, busesHere, driveTime, driven, fromBus, groundAt, inWay, isBlocked, parkedPose, planned, toBus, busPeople, busRiders, studentSeats, type BusNow, type Person } from '../src/index.ts';

const friday = 20_812, sunday = friday + 2; // 25 December 2026

test('a bus fits along the whole way out and home, mirrors and all', () => {
  const were = [...busesHere];
  for (const b of BUSES) for (const leg of ['out', 'in'] as const) {
    // Bus 1 leaves first and comes home last, so only it finds the other one parked.
    busesHere.splice(0, 9, ...(b ? [] : [parkedPose(1)]));
    const path = busPath(b, leg);
    for (let s = 0; s <= path.length; s += 0.5) {
      const p = busPose(path, s);
      if (p.z < BUS_EDGE + 4) continue;
      for (const [ahead, left] of [[BUS.nose, 0], [BUS.nose, BUS.mirrors], [BUS.nose, -BUS.mirrors], [1.5, BUS.half], [1.5, -BUS.half], [-1.5, BUS.half], [-1.5, -BUS.half], [-BUS.tail, BUS.half], [-BUS.tail, -BUS.half]] as const) {
        const q = fromBus(p, ahead, left);
        assert.ok(!isBlocked(q.x, q.z, 0, 0.3), `bus ${b + 1} ${leg} touches something at ${q.x.toFixed(1)}, ${q.z.toFixed(1)}`);
      }
      assert.ok(Math.abs(p.steer) < 0.85, 'the wheels turn no further than real ones');
    }
  }
  busesHere.splice(0, busesHere.length, ...were);
});

test('home again means the same place', () => {
  for (const b of BUSES) { const p = parkedPose(b), path = busPath(b, 'in'), q = busPose(path, path.length); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.3 && Math.abs(Math.sin(p.yaw - q.yaw)) < 0.03, `${b}`); }
});

test('the timetable: out in the evening, gone by seven, back at eight, never on Sunday', () => {
  const at = (day: number, h: number, m: number, b: 0 | 1 = 0) => planned(b, busAt(day, h * 60 + m)).leg;
  assert.equal(new Date(busAt(sunday, 720)).getUTCDay(), 0);
  assert.deepEqual([at(friday, 18, 49), at(friday, 18, 51), at(friday, 18, 53), at(friday, 18, 53, 1), at(friday, 18, 58, 1)], ['parked', 'out', 'gone', 'parked', 'out']);
  for (const b of BUSES) assert.equal(at(friday, 19, 0, b), 'gone');
  assert.deepEqual([at(friday + 1, 7, 59), at(friday + 1, 8, 3), at(friday + 1, 8, 10)], ['gone', 'in', 'parked']);
  assert.deepEqual([at(sunday, 18, 51), at(sunday, 23, 0), at(sunday + 1, 3, 0), at(sunday, 3, 0)], ['parked', 'parked', 'parked', 'gone']);
  const signs = (h: number, m: number) => Object.values(busSigns(0, 'parked', busAt(friday, h * 60 + m))).map(Number).join('');
  assert.deepEqual([signs(18, 29), signs(18, 31), signs(18, 41), signs(18, 48), signs(18, 49.8)], ['000', '100', '101', '111', '110']);
  assert.deepEqual([boarding(busAt(friday, 1119)), boarding(busAt(friday, 1121)), boarding(busAt(friday, 1131)), boarding(busAt(friday, 1138)), boarding(busAt(sunday, 1121))], [undefined, 0, 1, undefined, undefined]);
});

test('driving is steady, and slow', () => {
  const path = busPath(0, 'out');
  let last = 0;
  for (let t = 0; t < driveTime(path); t += 0.1) { const { s, v } = driven(path, t); assert.ok(s >= last && s - last < 0.6 && v < 5.7); last = s; }
  assert.ok(BUS_TIMES.leave[1] * 60 + driveTime(busPath(1, 'out')) < 19 * 3600);
});

test('someone in front is in the way, someone beside or behind is not', () => {
  const path = busPath(0, 'out'), s = 60, p = busPose(path, s), way = (ahead: number, left: number) => { const q = fromBus(p, ahead, left); return inWay(path, s, 6, q.x, q.z); };
  assert.deepEqual([way(6, 0), way(BUS.nose + 0.5, 0.9), way(0, BUS.half + 0.46), way(-BUS.tail - 0.6, 0), way(14, 0)], [true, true, false, false, false]);
  const { ahead, left } = toBus(p, ...Object.values(fromBus(p, 3, -2)) as [number, number]);
  assert.ok(Math.abs(ahead - 3) < 1e-9 && Math.abs(left + 2) < 1e-9);
});

test('students line up, climb in one by one and sit where nobody else does', () => {
  const parked: BusNow[] = BUSES.map((b) => ({ leg: 'parked', pose: parkedPose(b), home: 9e9 })), out: Person[] = [], sec = (h: number, m: number, s = 0) => busAt(friday, h * 60 + m) + s * 1000;
  assert.equal(busRiders(sunday).length, 0);
  for (const b of BUSES) { const seats = studentSeats(friday, b); assert.equal(new Set(seats).size, 11); assert.ok(seats.length < 20, 'players find seats'); }
  for (const r of busRiders(friday)) if (!r.driver) assert.ok(r.on > sec(18, 40) - busAt(friday, 0) && r.on < (BUS_TIMES.leave[r.bus] - BUS_TIMES.shut) * 60_000 - 6000, `${r.member.id} is on in time`);
  let bad = 0, seen = 0;
  for (let t = sec(18, 26); t < sec(18, 50); t += 1000) for (let i = busPeople(t, parked, out, 0) - 1; i >= 0; i--) {
    const p = out[i]!;
    if (p.floor !== undefined || !p.speed) continue;
    seen++;
    if (isBlocked(p.x, p.z, groundAt(p.x, p.z, 1), 0.1)) bad++;
  }
  assert.ok(seen > 1500 && bad / seen < 0.02, `${bad} of ${seen} walk through something`);
  const n = busPeople(sec(18, 49, 50), parked, out, 0), aboard = out.slice(0, n).filter((p) => p.seat);
  assert.ok(aboard.length >= 13 + 2, `${aboard.length}`);
  assert.equal(busPeople(sec(18, 58), parked.map((p, b) => (b ? p : { ...p, leg: 'gone' })), out, 0), 12);
  assert.equal(busPeople(busAt(friday + 1, 8 * 60 + 5), parked.map((p) => ({ ...p, leg: 'in' })), out, 0), 2, 'only the drivers come home');
});
