import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILDINGS, type Building } from '@iter/shared';
import { planWalls, type Tower } from '../src/world/kitPlan.ts';

const TOWERS: Tower[] = [{ side: -6.8, w: 5, face: 0.75 }, { side: 6.8, w: 5, face: 0.75 }];
const find = (label: string) => BUILDINGS.find((b) => b.label === label)!;

test('openings stay on their wall and never overlap, on every building', () => {
  for (const b of BUILDINGS) for (const { frame, holes } of planWalls(b, [])) holes.forEach((h, i) => {
    assert.ok(h.x0 > -frame.len / 2 && h.x1 < frame.len / 2 && h.y0 >= 0 && h.y1 < b.height, `${b.label}: opening leaves its wall`);
    for (const o of holes.slice(i + 1)) assert.ok(h.x1 <= o.x0 || o.x1 <= h.x0 || h.y1 <= o.y0 || o.y1 <= h.y0, `${b.label}: openings overlap`);
  });
});

test('a hostel gets one door, and nothing is cut behind its stair towers', () => {
  const walls = planWalls(find('BH-4'), TOWERS), front = walls.find((w) => w.front)!;
  assert.equal(walls.flatMap((w) => w.parts).filter((p) => p.part === 'door').length, 1);
  for (const h of front.holes) for (const t of TOWERS) assert.ok(h.x1 <= t.side - t.w / 2 || h.x0 >= t.side + t.w / 2);
});

test('the C-Block lobby keeps a plain wall', () => {
  const front = planWalls(find('C-BLOCK'), []).find((w) => w.front)!;
  assert.ok(front.holes.length > 10);
  assert.ok(!front.holes.some((h) => h.y0 < 3.6 && h.x0 < 6 && h.x1 > -6));
});

test('a moved building keeps the same parts', () => {
  const b = find('C-BLOCK'), moved: Building = { ...b, polygon: b.polygon.map(([x, z]) => [x + 40, z - 25] as const), sign: { ...b.sign, x: b.sign.x + 40, z: b.sign.z - 25 } };
  const shape = (q: Building) => planWalls(q, []).map((w) => w.parts.map((p) => `${p.part} ${p.side.toFixed(2)} ${p.y.toFixed(2)}`));
  assert.deepEqual(shape(moved), shape(b));
});
