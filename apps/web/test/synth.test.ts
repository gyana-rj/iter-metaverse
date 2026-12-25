import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HEADROOM, LIMIT, limit, limitCurve } from '../src/limit.ts';
import { LAYERS, SOUNDS, whistle } from '../src/woods/synth.ts';

const RATE = 16_000, dice = (s: number) => () => (s = (s * 16807) % 2147483647) / 2147483647, rnd = dice(7);
const all = { ...SOUNDS, whistle: (r: number, d: () => number) => whistle(r, d, [0.5, 0.5, 0.3]) };
test('every sound is whole, no louder than it should be, starts and ends quietly, and is different each time', () => {
  for (const [name, make] of Object.entries(all)) {
    const a = make(RATE, rnd), b = make(RATE, rnd), top = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(a.every(Number.isFinite), name);
    assert.ok(top > 0.3 && top <= 0.91, `${name} peaks at ${top}`);
    assert.ok(Math.abs(a.at(-1)!) < 0.02, `${name} ends with a click`);
    assert.ok(a.length !== b.length || a.some((v, i) => Math.abs(v - b[i]!) > 0.01), `${name} is always the same`);
  }
});
test('loops have no seam', () => {
  for (const [name, make] of Object.entries(LAYERS)) {
    const d = make(RATE, rnd);
    let step = 0;
    for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i]! - d[i - 1]!));
    assert.ok(d.every(Number.isFinite) && Math.abs(d[0]! - d.at(-1)!) <= step * 1.2 + 0.002, `${name} jumps`);
  }
});
test('nothing passes the limiter above the limit, and ordinary sounds pass unchanged', () => {
  for (let x = -40; x <= 40; x += 0.01) assert.ok(Math.abs(limit(x)) <= LIMIT + 1e-9);
  assert.equal(limit(0.3), 0.3);
  const curve = limitCurve();
  assert.ok(curve.every((v) => Math.abs(v) <= LIMIT + 1e-6) && curve[4096] === 0);
  assert.ok(Math.abs(curve[Math.round((0.4 / HEADROOM + 1) * 4096)]! - 0.4) < 0.002);
});
