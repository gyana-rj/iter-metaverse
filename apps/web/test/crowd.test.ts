import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Person } from '@iter/shared';
import { CLIPS, type ClipId, clipFor, clipOf, phaseOf } from '../src/crowd/poses.ts';
import { murmur } from '../src/crowd/murmur.ts';
import { governor } from '../src/crowd/share.ts';

test('a slow device shows fewer students, one hitch changes nothing, and more come back slowly', () => {
  const g = governor(60), run = (fps: number, s: number) => { let part = 1; for (let i = 0; i < fps * s; i++) part = g(1 / fps); return part; };
  assert.equal(run(60, 10), 1);
  assert.equal(run(40, 2.2), 1);
  assert.equal(run(60, 4), 1);
  assert.ok(run(40, 60) <= 0.2 + 1e-9, 'never fewer than a fifth, and soon there');
  const soon = run(60, 60), later = run(60, 3000);
  assert.ok(soon < 0.4 && later > 0.9, `${soon}, then ${later}`);
  assert.equal(governor(30)(0.034), 1);
});

test('every pose is whole, and each clip ends where it begins', () => {
  for (const id of Object.keys(CLIPS) as ClipId[]) {
    const { pose } = clipOf(id), a = pose(0) as unknown as Record<string, number>, b = pose(0.99999) as unknown as Record<string, number>;
    for (const k of Object.keys(a)) assert.ok(Number.isFinite(a[k]) && Math.abs(a[k]! - b[k]!) < 0.01, `${id} ${k}: ${a[k]} and ${b[k]}`);
  }
  const p = { id: 77, speed: 1.3, doing: 'walk', food: true, look: { wear: 0, style: 0.1 } } as Person;
  assert.equal(clipFor(p, p.look), 'walk-plate');
  assert.ok(phaseOf(p, 'walk-plate', 1.8e12) >= 0 && phaseOf(p, 'walk-plate', 1.8e12) < 1);
});

test('the murmur is never too loud and joins up', () => {
  const d = murmur(8000, () => 0.37), top = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(d.length === 56_000 && Math.abs(top - 1) < 1e-6 && Math.abs(d[0]! - d.at(-1)!) < 0.35);
});
