import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stack, type Box } from '../src/players/tags.ts';

test('name tags in a crowd never overlap, and the nearest one never moves', () => {
  const rnd = (i: number) => { const s = Math.sin(i * 127.1) * 43758.5; return s - Math.floor(s); };
  const tags = Array.from({ length: 30 }, (_, i): Box => ({ x: rnd(i) * 600, y: rnd(i + 40) * 60, w: 60 + rnd(i + 80) * 80, h: 28 }));
  const lifts = stack(tags), shown = tags.flatMap((t, i) => (lifts[i] === null ? [] : [{ ...t, y: t.y + lifts[i]! }]));
  assert.equal(lifts[0], 0);
  assert.ok(shown.length > 8 && lifts.every((l) => l === null || l >= 0));
  shown.forEach((a, i) => shown.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || a.y + a.h <= b.y || b.y + b.h <= a.y)));
});
