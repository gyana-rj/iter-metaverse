import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BALL_RADIUS, GOAL, PITCH, dirToWorld, fromPitch, type Team } from '@iter/shared';
import { BALL, FUTSAL_TIMINGS, FutsalMatch, type FutsalEvent, type Walker } from '../src/futsal.ts';

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A match with a hand-turned clock. Everyone stands at u = 0 unless told otherwise. */
function setup(ids: number[], over: Partial<typeof FUTSAL_TIMINGS> = {}) {
  const match = new FutsalMatch({ ...FUTSAL_TIMINGS, ...over }, rnd), walkers = new Map<number, Walker>(), log: FutsalEvent[] = [];
  let now = 1000;
  const put = (id: number, u: number, v: number, du = 1, dv = 0) => {
    const [x, z] = fromPitch(u, v), [dx, dz] = dirToWorld(du, dv);
    walkers.set(id, { id, name: `P${id}`, x, y: 0, z, yaw: Math.atan2(dx, dz) });
  };
  const run = (ms: number) => { for (const end = now + ms; now < end;) log.push(...match.tick((now += 50), walkers).events); };
  const until = (phase: string, max = 400_000) => { for (const end = now + max; match.phase !== phase;) { assert.ok(now < end, `never reached ${phase}`); run(50); } };
  for (const id of ids) { put(id, 0, 6); match.join(walkers.get(id)!, now); }
  return { match, walkers, log, put, run, until, now: () => now };
}
/** Four humans leave no room for bots, so nothing but the test moves the ball. */
const quiet = (over?: Partial<typeof FUTSAL_TIMINGS>) => { const s = setup([1, 2, 3, 4], over); for (const id of [1, 2, 3, 4]) s.put(id, 0, 7); s.until('playing'); return s; };

test('the ball never leaves the pitch in 10,000 random kicks', () => {
  const { match, now } = quiet({ playing: 1e9 });
  for (let i = 0; i < 10_000; i++) {
    const a = rnd() * 7, speed = rnd() * 40;
    Object.assign(match.ball, { vu: Math.cos(a) * speed, vv: Math.sin(a) * speed, vh: match.ball.h < 1.5 ? rnd() * 8 : 0 });
    for (let k = 0; k < 6; k++) {
      match.step(1 / 60, now());
      const { u, v, h, vu, vv } = match.ball;
      assert.ok(Math.abs(u) <= PITCH.w / 2 - BALL_RADIUS + 1e-6 && Math.abs(v) <= PITCH.d / 2 - BALL_RADIUS + 1e-6, `escaped to ${u}, ${v}`);
      assert.ok(h >= 0 && h < 6 && Math.hypot(vu, vv) <= BALL.maxSpeed + 1e-6);
    }
  }
});

test('a goal counts once, and only between the posts and under the bar', () => {
  const shoot = (v: number, h: number, side = 1) => {
    const s = quiet();
    Object.assign(s.match.ball, { u: 0, v, h, vu: 22 * side, vv: 0, vh: h ? 1.5 : 0 });
    s.run(1500);
    return s.match.score;
  };
  assert.deepEqual(shoot(0, 0), [1, 0]);
  assert.deepEqual(shoot(1.2, 0), [1, 0]);
  assert.deepEqual(shoot(-1.2, 0, -1), [0, 1]);
  assert.deepEqual(shoot(2.2, 0), [0, 0], 'wide');
  assert.deepEqual(shoot(-1.6, 0), [0, 0], 'post');
  const over = quiet();
  Object.assign(over.match.ball, { u: 11, v: 0, h: 2.6, vu: 22, vh: 2 });
  over.run(50);
  assert.deepEqual(over.match.score, [0, 0], 'over the bar');
});

test('walking the ball over the line is a goal, and the match resets to the centre', () => {
  const s = quiet();
  Object.assign(s.match.ball, { u: 10.5, v: 0 });
  for (let u = 9; u < GOAL.line + 0.3; u += 0.25) { s.put(1, u, 0); s.run(50); }
  assert.deepEqual(s.match.score, [1, 0]);
  const goal = s.log.find((e) => e.e === 'goal');
  assert.ok(goal?.e === 'goal' && goal.id === 1 && goal.team === s.match.members.get(1)!.team && !goal.own);
  assert.equal(s.match.phase, 'goal');
  s.put(1, 0, 7);
  s.run(FUTSAL_TIMINGS.goal + 100);
  assert.equal(s.match.phase, 'playing');
  assert.ok(Math.hypot(s.match.ball.u, s.match.ball.v) < 0.1);
});

test('joining balances the teams, up to five a side', () => {
  const { match, walkers, put, now } = setup([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const size = (t: Team) => match.humans.filter((m) => m.team === t).length;
  assert.deepEqual([size(0), size(1)], [5, 5]);
  put(11, 0, 0);
  assert.equal(match.join(walkers.get(11)!, now()), false);
  const left = match.humans.find((m) => m.team === 0)!.id;
  match.leave(left);
  assert.equal(match.join(walkers.get(11)!, now()), true);
  assert.equal(match.members.get(11)!.team, 0);
  assert.equal(match.join({ ...walkers.get(1)!, id: 12, x: PITCH.x + 40 }, now()), false, 'not from outside the pitch');
});

test('bots fill each side to two and make way for people', () => {
  const { match, walkers, put, now } = setup([1]);
  const bots = (t: Team) => [...match.members.values()].filter((m) => m.id < 0 && m.team === t).length;
  assert.deepEqual([bots(0), bots(1)], [1, 2]);
  put(2, 0, 0);
  match.join(walkers.get(2)!, now());
  assert.deepEqual([bots(0), bots(1)], [1, 1]);
  match.leave(2);
  assert.deepEqual([bots(0), bots(1)], [1, 2]);
  assert.equal(new Set(match.state(0).slots.map((s) => s.name)).size, 4);
  match.leave(1);
  assert.equal(match.members.size, 0, 'nobody to play with, so the bots go home');
});

test('a slot is freed by disconnecting, or by five seconds off the pitch', () => {
  const { match, walkers, put, run } = setup([1, 2]);
  walkers.delete(1);
  run(50);
  assert.ok(!match.members.has(1));
  put(2, 60, 0);
  run(4000);
  assert.ok(match.members.has(2), 'a short trip outside is fine');
  run(1500);
  assert.ok(!match.members.has(2));
});

test('a tie goes to a golden goal, then a draw, then a rematch', () => {
  const s = quiet({ playing: 5_000 });
  s.until('golden', 6_000);
  s.until('result', 61_000);
  assert.deepEqual(s.log.findLast((e) => e.e === 'end'), { e: 'end', winner: null, players: s.log.flatMap((e) => (e.e === 'end' ? e.players : [])) });
  s.until('countdown', 9_000);
  s.until('golden', 10_000);
  Object.assign(s.match.ball, { u: 9, v: 0, vu: 20, vv: 0 });
  s.run(500);
  assert.equal(s.match.phase, 'result');
  const end = s.log.findLast((e) => e.e === 'end');
  assert.ok(end?.e === 'end' && end.winner === 0);
});

test('first to five wins at once', () => {
  const s = quiet();
  for (let i = 0; i < 5; i++) { s.until('playing', 3000); Object.assign(s.match.ball, { u: 11, v: 0, vu: 20, vv: 0 }); s.run(200); }
  assert.deepEqual(s.match.score, [5, 0]);
  assert.equal(s.match.phase, 'result');
});

test('kicks need reach, a cooldown and a live match', () => {
  const s = setup([1, 2, 3, 4]);
  for (const id of [2, 3, 4]) s.put(id, 0, 7);
  s.put(1, -1, 0);
  assert.equal(s.match.kick(1, 1, s.now()), false, 'not before kick-off');
  s.until('playing');
  s.put(1, -1.9, 0);
  s.run(50);
  assert.equal(s.match.kick(1, 1, s.now()), false, 'out of reach');
  assert.equal(s.match.kick(99, 1, s.now()), false, 'not in the match');
  s.put(1, -1, 0);
  s.run(50);
  assert.equal(s.match.kick(1, 1, s.now()), true);
  assert.ok(s.match.ball.vu > 20 && Math.abs(s.match.ball.vv) < 0.01, 'goes the way the player faces');
  assert.equal(s.match.kick(1, 1, s.now() + 200), false, 'cooldown');
});

test('bots play a lively but beatable match', () => {
  const s = setup([1], { playing: 600_000 });
  s.run(20_000);
  const spots = new Set<string>();
  let nearCentre = 0;
  for (let i = 0; i < 400; i++) { s.run(250); spots.add(`${Math.round(s.match.ball.u / 3)},${Math.round(s.match.ball.v / 3)}`); if (Math.abs(s.match.ball.u) < 9) nearCentre++; }
  assert.ok(spots.size > 12 && nearCentre > 80, `ball gets around: ${spots.size} cells, ${nearCentre} central`);
});
