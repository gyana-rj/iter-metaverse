import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILDINGS, type Building } from '@iter/shared';
import { designOf } from '../src/world/designs.ts';
import { GLAZED, lights, planWalls, type Tower } from '../src/world/kitPlan.ts';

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

test('two windows in five are lit, on every building', () => {
  for (const b of BUILDINGS) {
    const walls = planWalls(b, []), panes = walls.flatMap((w) => w.parts).filter((p) => GLAZED.has(p.part)).length;
    const lit = walls.reduce((n, w, i) => n + lights(i, w.parts).size, 0);
    assert.ok(Math.abs(lit / panes - 0.4) < 0.06, `${b.label}: ${lit} of ${panes} lit`);
  }
});

test('hostels have at least four designs that differ in shape, not only in paint', () => {
  const shapes = BUILDINGS.filter((b) => b.kind === 'hostel' || b.kind === 'ladies').map((b) => { const d = designOf(b); return [d.balcony?.part, d.stair, d.parapet, d.window, d.group].join(); });
  assert.ok(new Set(shapes).size >= 4, shapes.join('\n'));
  for (const pick of [(b: Building) => designOf(b).balcony?.part, (b: Building) => designOf(b).stair, (b: Building) => designOf(b).parapet]) assert.ok(new Set(BUILDINGS.filter((b) => b.kind === 'hostel').map(pick)).size >= 3);
});

test('a building nobody designed still gets a full design', () => {
  const d = designOf({ label: 'BH-99', kind: 'hostel', style: 'beige' });
  assert.ok(d.wall && d.window && d.balcony);
});

test('nothing sticks out into the alley beside the futsal cage', () => {
  const alley = planWalls(find('C-BLOCK'), []).filter((w) => w.frame.z < -20 && Math.cos(w.frame.yaw) < -0.5);
  assert.ok(alley.length > 0);
  for (const w of alley) assert.ok(!w.parts.some((p) => /sunshade|ac_unit|drainpipe|balcony|fin|parapet_/.test(p.part)));
});

test('a moved building keeps the same parts, landmarks too', () => {
  const shape = (q: Building) => planWalls(q, []).map((w) => w.parts.map((p) => `${p.part} ${p.side.toFixed(2)} ${p.y.toFixed(2)}`));
  for (const b of ['BH-4', 'E-BLOCK', 'CENTRAL LIBRARY'].map(find)) {
    const moved: Building = { ...b, polygon: b.polygon.map(([x, z]) => [x + 140, z - 25] as const), sign: { ...b.sign, x: b.sign.x + 140, z: b.sign.z - 25 } };
    assert.deepEqual(shape(moved), shape(b));
  }
});
