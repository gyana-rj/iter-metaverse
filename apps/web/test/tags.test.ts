import assert from 'node:assert/strict';
import { test } from 'node:test';
import { middle } from '../src/hud/keyboard.ts';
import { stack, type Box } from '../src/players/tags.ts';

test('name tags in a crowd never overlap, and the nearest one never moves', () => {
  const rnd = (i: number) => { const s = Math.sin(i * 127.1) * 43758.5; return s - Math.floor(s); };
  const tags = Array.from({ length: 30 }, (_, i): Box => ({ x: rnd(i) * 600, y: rnd(i + 40) * 60, w: 60 + rnd(i + 80) * 80, h: 28 }));
  const lifts = stack(tags), shown = tags.flatMap((t, i) => (lifts[i] === null ? [] : [{ ...t, y: t.y + lifts[i]! }]));
  assert.equal(lifts[0], 0);
  assert.ok(shown.length > 8 && lifts.every((l) => l === null || l >= 0));
  shown.forEach((a, i) => shown.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || a.y + a.h <= b.y || b.y + b.h <= a.y)));
});

test('speech bubbles never cover each other or a name, stay on the screen, and the newest comes first', () => {
  const names: Box[] = Array.from({ length: 9 }, (_, i) => ({ x: i * 60 - 240, y: (i % 3) * 15, w: 55, h: 20 })), placed = [...names];
  const talk = Array.from({ length: 9 }, (_, i): Box => ({ x: (i * 97) % 480 - 240, y: (i * 7) % 20, w: 120 + (i % 3) * 50, h: 25 + (i % 4) * 18 }));
  const lifts = stack(talk, placed, 200), shown = [...names, ...talk.flatMap((t, i) => (lifts[i] === null ? [] : [{ ...t, y: t.y + lifts[i]! }]))];
  assert.notEqual(lifts[0], null);
  assert.ok(shown.length > names.length + 3 && shown.every((b) => b.y + b.h <= 200));
  shown.slice(names.length).forEach((b, i) => shown.slice(0, names.length + i).forEach((a) => assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 || a.y + a.h <= b.y || b.y + b.h <= a.y)));
});
test('with a keyboard up, the picture is centred in what is left beside or under the chat', () => {
  assert.deepEqual(middle(740, 360, 160, { right: 426, bottom: 156 }), { x: 213, y: -100 });
  assert.deepEqual(middle(390, 844, 504, { right: 378, bottom: 150 }), { x: 0, y: -95 });
});
