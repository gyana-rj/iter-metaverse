import assert from 'node:assert/strict';
import { test } from 'node:test';
import { music } from '../src/camp/sit.ts';
import type { Body } from '../src/net.ts';
import { LEG, RIDE, cadence, gait, still, step, type Pose } from '../src/players/pose.ts';

const FPS = 60, run = (v: number) => Math.max(0, Math.min(1, (v - 5.5) / 5));
const body = (over: Partial<Body> = {}): Body => ({ x: 0, y: 0, z: 0, yaw: 0, anim: 0, emote: 0, emoteUntil: 0, kickAt: -Infinity, levelAt: -Infinity, riding: false, ...over });
/** How far each hip-to-ankle line is from what the leg can span. */
const legs = (p: Pose) => ([[p.footLx, p.footLy, p.footLz, p.pitchL, 1], [p.footRx, p.footRy, p.footRz, p.pitchR, -1]] as const).map(([x, y, z, a, m]) =>
  Math.hypot(x - p.hipX - m * LEG.hipX, y + LEG.down * Math.cos(a) + LEG.ahead * Math.sin(a) - (p.hipY - LEG.drop), z + LEG.down * Math.sin(a) - LEG.ahead * Math.cos(a) - p.hipZ));

test('a foot on the ground stays where it landed, at every speed', () => {
  for (const v of [2, 5.5, 8, 11]) {
    const rate = cadence(v);
    let worst = 0, planted = 0;
    for (let i = 0; i < 400; i++) {
      const t = i / 400 * (Math.PI * 2) / rate, dt = 0.002, a = gait(t * rate, v, run(v)), b = gait((t + dt) * rate, v, run(v));
      for (const [y0, z0, y1, z1] of [[a.footLy, a.footLz, b.footLy, b.footLz], [a.footRy, a.footRz, b.footRy, b.footRz]] as const) if (!y0 && !y1) {
        worst = Math.max(worst, Math.abs((z1 - z0) / dt + v));
        planted++;
      }
    }
    assert.ok(planted > 40, `${v} m/s: feet do touch the ground`);
    assert.ok(worst < 0.01, `${v} m/s: slides at ${worst.toFixed(2)} m/s`);
  }
});

test('legs can reach every step without locking the knee', () => {
  for (const v of [1, 3, 5.5, 8, 11]) for (let i = 0; i < 60; i++) for (const d of legs(gait(i / 60 * Math.PI * 2, v, run(v)))) assert.ok(d < LEG.thigh + LEG.shin + 0.02, `${v} m/s, step ${i}: needs ${d.toFixed(3)} m`);
  for (const d of legs(RIDE)) assert.ok(d < 0.75, 'knees are bent on the scooter');
});

test('a kick moves the leg on its first frame and is over in 260 ms', () => {
  const b = body(), m = still(b);
  let now = 1000;
  for (let i = 0; i < 30; i++) step(m, b, 1, 1 / FPS, now += 1000 / FPS);
  const before = m.shown.footRz;
  b.kickAt = now;
  step(m, b, 1, 1 / FPS, now += 1000 / FPS);
  assert.ok(Math.abs(m.shown.footRz - before) > 0.02, 'the foot has already moved');
  let far = 0;
  for (let i = 0; i < 8; i++) far = Math.max(far, step(m, b, 1, 1 / FPS, now += 1000 / FPS).footRz);
  assert.ok(far > 0.45, `swings through to ${far.toFixed(2)} m`);
  for (let i = 0; i < 30; i++) step(m, b, 1, 1 / FPS, now += 1000 / FPS);
  assert.ok(Math.abs(m.shown.footRz - before) < 0.02, 'and comes back');
});

test('changing pose never snaps', () => {
  const b = body(), m = still(b);
  let now = 5000, last = step(m, b, 1, 0, now);
  const acts: (() => void)[] = [() => { b.anim = 1; }, () => { b.anim = 2; }, () => { b.anim = 3; }, () => { b.anim = 0; }, () => Object.assign(b, { emote: 2, emoteUntil: now + 400 }), () => { b.riding = true; }, () => { b.riding = false; }];
  for (const act of acts) {
    act();
    for (let i = 0; i < 40; i++) {
      if (b.anim === 1 || b.anim === 2) b.z += (b.anim === 1 ? 5.5 : 11) / FPS;
      const p = step(m, b, 1, 1 / FPS, now += 1000 / FPS);
      assert.ok(Math.abs(p.hipY - last.hipY) < 0.09 && Math.abs(p.armLx - last.armLx) < 0.6 && Math.abs(p.armRz - last.armRz) < 0.6, 'no jump between frames');
      last = p;
    }
  }
});

test('walking turns into running within about 0.2 s, without a jump', () => {
  const b = body({ anim: 1 }), m = still(b);
  let now = 5000;
  const go = (speed: number) => { b.z += speed / FPS; step(m, b, 1, 1 / FPS, now += 1000 / FPS); return m.run; };
  for (let i = 0; i < 60; i++) go(5.5);
  assert.ok(m.run < 0.05);
  b.anim = 2;
  const runs = Array.from({ length: Math.round(FPS * 0.3) }, () => go(11));
  assert.ok(runs[Math.round(FPS * 0.1)]! < 0.7 && runs.at(-1)! > 0.9, 'takes its time, but not long');
  runs.forEach((r, i) => assert.ok(r - (runs[i - 1] ?? 0) <= 1 / FPS / 0.2 + 1e-6));
});

test('sitting and dancing keep both feet within reach, and sitting stays on the bench', () => {
  const b = body({ seat: 0 }), m = still(b), n = still(body({ emote: 5 }));
  for (let i = 0; i < 900; i++) {
    const sat = step(m, b, 3, 1 / 30, 1000 + i * 33);
    if (i > 60) assert.ok(Math.abs(sat.hipY - 0.555) < 0.03, `hips at ${sat.hipY}`);
    if (i > 60) for (const d of legs(sat)) assert.ok(d < LEG.thigh + LEG.shin + 0.02);
  }
  for (const emote of [5, 6, 7] as const) for (let i = 0; i < 60; i++) {
    music.beat = i / 15;
    for (const d of legs(step(n, body({ emote, emoteUntil: Infinity }), 3, 1 / 30, 50_000 + i * 33))) assert.ok(d < LEG.thigh + LEG.shin + 0.02, `move ${emote}: needs ${d}`);
  }
});
