import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GARDEN, ROADS, ROUTE, SHOPS, ZONES, lineDistance, toShop } from '@iter/shared';
import { BEDS, BOUGAINVILLEA, LAWNS, SHRUBS } from '../src/world/lawns.ts';

const solid = [...LAWNS.benches, ...LAWNS.bins, ...LAWNS.boards, ...LAWNS.cycles, ...BEDS, ...SHRUBS, ...BOUGAINVILLEA];

test('lawn furniture and plants block no road, race route, footpath or door', () => {
  for (const [x, z] of solid) {
    for (const r of ROADS) assert.ok(lineDistance(x, z, r.points) > r.width / 2 + 0.7, `on ${r.id} at ${x}, ${z}`);
    assert.ok(lineDistance(x, z, ROUTE) > 2.6, `on the race route at ${x}, ${z}`);
    assert.ok(lineDistance(x, z, GARDEN.walkway) > 1.2, `on the garden walk at ${x}, ${z}`);
    for (const p of LAWNS.paths) assert.ok(lineDistance(x, z, p.points) > p.width / 2 + 0.3, `on ${p.id} at ${x}, ${z}`);
    for (const q of ZONES) assert.ok(Math.hypot(q.x - x, q.z - z) > 1.5, `at the door of ${q.label}`);
  }
});

test('the lawns are furnished', () => {
  assert.ok(LAWNS.pads.length >= 20);
  for (const kind of ['benches', 'bins', 'boards', 'cycles', 'beds', 'shrubs'] as const) assert.ok(LAWNS[kind].length >= 5, `${kind}: ${LAWNS[kind].length}`);
});

test('no bench, bin, cycle, board or footpath stands in a shop', () => {
  const things = [...LAWNS.benches, ...LAWNS.bins, ...LAWNS.boards, ...LAWNS.cycles, ...LAWNS.shrubs, ...LAWNS.beds, ...LAWNS.paths.flatMap((p) => p.points)];
  for (const s of SHOPS) for (const [x, z] of things) { const { u, out } = toShop(s, x, z); assert.ok(Math.abs(u) > s.w / 2 + 0.3 || out > 0.6 || out < -s.d - 0.3, `${s.name}: ${x}, ${z}`); }
});
