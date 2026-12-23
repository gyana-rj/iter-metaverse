import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE, START, gridSpot } from '@iter/shared';
import { GroupRace, RACE_TIMINGS } from '../src/race.ts';
import { Trials, type TrialEvent } from '../src/trial.ts';
import { autopilot } from './autopilot.ts';

const who = { id: 1, name: 'Asha', yaw: 0 };
/** One whole lap by the autopilot. */
function lap(trials: Trials, id = 1, now = 0) {
  const rider = autopilot(), log: TrialEvent[] = [];
  for (const end = now + 120_000; now < end && !log.some((e) => e.e === 'finish' || e.e === 'void');) {
    rider.step(1 / 60); rider.step(1 / 60); rider.step(1 / 60);
    const ev = trials.move({ ...rider.p, id, name: `R${id}` }, (now += 50));
    if (ev) log.push(ev);
  }
  return { log, now };
}

test('a clean lap passes every gate in order and records a ghost', () => {
  const trials = new Trials(), { log } = lap(trials);
  assert.equal(log[0]!.e, 'start');
  assert.deepEqual(log.flatMap((e) => (e.e === 'gate' ? [e.next] : [])), COURSE.slice(1).map((_, i) => i + 1));
  const end = log.at(-1)!;
  assert.ok(end.e === 'finish' && end.record && end.ms > 25_000 && end.ms < 70_000, JSON.stringify(end));
  const { ghost } = trials.record!;
  assert.ok(Math.abs(ghost.length - end.ms / 100) < 5, `${ghost.length} points`);
  assert.ok(ghost.every(([x, z], i) => !i || Math.hypot(x - ghost[i - 1]![0], z - ghost[i - 1]![1]) < 2.5));
});

/** Visits points at a believable speed. */
function visit(trials: Trials, stops: { x: number; z: number }[]) {
  const log: TrialEvent[] = [], at = { x: stops[0]!.x, z: stops[0]!.z };
  let now = 0;
  for (const s of stops) for (let d = Infinity; d > 0.5;) {
    d = Math.hypot(s.x - at.x, s.z - at.z);
    const k = Math.min(1, 0.6 / (d || 1));
    at.x += (s.x - at.x) * k; at.z += (s.z - at.z) * k;
    const ev = trials.move({ ...who, ...at }, (now += 50));
    if (ev) log.push(ev);
  }
  return log;
}

test('gates only count in order', () => {
  const log = visit(new Trials(), [START, COURSE[1]!, COURSE[2]!, COURSE[3]!, START]);
  assert.ok(!log.some((e) => e.e === 'finish'));
  const backwards = visit(new Trials(), [START, ...COURSE.slice(0, -1).reverse(), START]);
  assert.ok(!backwards.some((e) => e.e === 'finish'));
});

test('jumping ahead or riding too fast voids the lap', () => {
  const start = () => { const t = new Trials(); t.move({ ...who, ...START }, 0); assert.equal(t.move({ ...who, x: START.x + 6, z: START.z }, 50)!.e, 'start'); return t; };
  assert.equal(start().move({ ...who, ...COURSE[5]! }, 100)!.e, 'void');
  const fast = start();
  let voided = false;
  for (let i = 1; i < 60 && !voided; i++) voided = fast.move({ ...who, x: START.x + 6 + i * 1.5, z: START.z }, 50 + i * 50)?.e === 'void'; // 30 m/s
  assert.ok(voided);
  const quit = start();
  assert.equal(quit.cancel(1), true, 'getting off or teleporting gives the lap up');
  assert.equal(quit.move({ ...who, ...COURSE[0]! }, 5000), null);
});

test('a record is only replaced by a faster lap', () => {
  const t = new Trials();
  assert.equal(t.offer({ name: 'A', ms: 40_000, ghost: [] }), true);
  assert.equal(t.offer({ name: 'B', ms: 40_000, ghost: [] }), false);
  assert.equal(t.offer({ name: 'C', ms: 41_000, ghost: [] }), false);
  assert.equal(t.record!.name, 'A');
  assert.equal(t.offer({ name: 'D', ms: 39_999, ghost: [] }), true);
  assert.equal(t.record!.name, 'D');
});

function race(n: number) {
  const r = new GroupRace(), where = new Map<number, { x: number; z: number }>();
  for (let id = 1; id <= n; id++) { r.enter({ id, name: `R${id}` }, 0); where.set(id, gridSpot(id % 8)); }
  let now = 0;
  return { r, where, to: (ms: number) => { while (now < ms) r.tick((now += 50), where); }, now: () => now };
}
const GO = RACE_TIMINGS.lobby + RACE_TIMINGS.countdown + 100;

test('a group race holds eight, ranks live, and ends 30 s after the first finisher', () => {
  const { r, to, now } = race(9);
  assert.equal(r.ids.length, 8);
  to(RACE_TIMINGS.lobby + 100);
  assert.equal(r.phase, 'countdown');
  assert.equal(r.enter({ id: 20, name: 'Late' }, now()), false);
  to(GO);
  r.reached(3, 2); r.reached(5, 1);
  assert.deepEqual(r.state(now()).racers.slice(0, 2).map((x) => x.id), [3, 5]);
  to(GO + 40_000);
  r.finish(5, 40_000, now());
  to(GO + 69_000);
  assert.equal(r.phase, 'running');
  r.finish(3, 69_000, now());
  to(GO + 70_200);
  assert.equal(r.phase, 'podium');
  assert.deepEqual(r.state(now()).racers.slice(0, 2).map((x) => [x.id, x.ms]), [[5, 40_000], [3, 69_000]]);
  to(GO + 81_000);
  assert.equal(r.phase, 'idle');
  assert.equal(r.enter({ id: 1, name: 'again' }, now()), true);
});

test('riders quitting never leave a race hanging', () => {
  const a = race(3);
  a.to(GO);
  a.r.finish(1, 30_000, a.now());
  a.r.quit(2);
  a.r.quit(1); // already finished: the result stands
  a.r.quit(3);
  a.to(GO + 200);
  assert.equal(a.r.phase, 'podium');
  const b = race(2);
  b.r.quit(1); b.r.quit(2);
  b.to(100);
  assert.equal(b.r.phase, 'idle', 'an empty lobby closes');
  const c = race(2);
  c.to(GO);
  c.r.quit(1); c.r.quit(2);
  c.to(GO + 100);
  assert.equal(c.r.phase, 'idle');
});
