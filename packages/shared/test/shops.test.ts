import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AREAS, HOURS, customersAt, hourText, isOpen, istStart, BUILDINGS, PROPS, ROADS, ROUTE, SHOPS, SHOP_SOLIDS, SHOP_ZONES, TRAVEL, ZONES, fromShop, isBlocked, lineDistance, moveWithCollision, toShop } from '../src/index.ts';

/** Points all over a shop's floor and the strip its customers stand on. */
const floor = SHOPS.flatMap((s) => Array.from({ length: 63 }, (_, i) => ({ s, ...fromShop(s, ((i % 9) / 8 - 0.5) * (s.w + 0.4), 0.8 - Math.floor(i / 9) * ((s.d + 0.8) / 6)) })));

test('the shops stand on free ground: off roads, paths, doors, courts, the race route, trees and each other', () => {
  for (const { s, x, z } of floor) {
    for (const r of ROADS) assert.ok(lineDistance(x, z, r.points) > r.width / 2 + 0.2, `${s.name} on ${r.id}`);
    assert.ok(lineDistance(x, z, ROUTE) > 6, `${s.name} on the race route`);
    for (const q of ZONES) assert.ok(Math.hypot(q.x - x, q.z - z) > 4, `${s.name} at the door of ${q.label}`);
    for (const [px, pz] of [...PROPS.trees, ...PROPS.palms, ...PROPS.lamps, ...PROPS.benches]) assert.ok(Math.hypot(px - x, pz - z) > 0.6, `${s.name} at a tree, lamp or bench`);
    for (const a of [...AREAS, ...BUILDINGS]) assert.ok(x < a.bounds[0] - 1 || x > a.bounds[2] + 1 || z < a.bounds[1] - 1 || z > a.bounds[3] + 1, `${s.name} in ${a.label}`);
    for (const o of SHOPS) if (o !== s) { const { u, out } = toShop(o, x, z); assert.ok(Math.abs(u) > o.w / 2 || out > 0.1 || out < -o.d, `${s.name} in ${o.name}`); }
  }
});

test('customers can walk up to each counter but not through it, and fast travel lands in front', () => {
  for (const s of SHOPS) {
    const zone = SHOP_ZONES.find((z) => z.id === s.id)!, p = { ...fromShop(s, 0, 3), y: 0 };
    assert.ok(TRAVEL.includes(zone) && zone.label === s.name && !isBlocked(zone.x, zone.z, 0));
    const to = fromShop(s, 0, -4);
    moveWithCollision(p, to.x - p.x, to.z - p.z);
    const { out } = toShop(s, p.x, p.z);
    assert.ok(out > 0 && out < 0.8, `${s.name}: stopped ${out} m in front`);
    for (const [u0, o0, u1, o1] of SHOP_SOLIDS[s.id]) { const m = fromShop(s, (u0 + u1) / 2, (o0 + o1) / 2); assert.ok(isBlocked(m.x, m.z, 0)); }
  }
  assert.deepEqual(SHOPS.map((s) => s.name).sort(), ['BOOK ISLAND', 'DAHI', 'GAYATRI', 'MAMAN MOMOS']);
});

test('opening hours, and a short line of students that nobody sees outside them', () => {
  const day = istStart(20_000), at = (h: number, m = 0) => day + (h * 60 + m) * 60_000;
  assert.deepEqual([at(8, 59), at(9), at(19, 59), at(20)].map((t) => isOpen('dahi', t)), [false, true, true, false]);
  assert.deepEqual([at(15, 59), at(16), at(20, 59), at(21)].map((t) => isOpen('momos', t)), [false, true, true, false]);
  assert.equal(hourText(HOURS.momos[0]), '4 PM');
  let most = 0, sum = 0;
  for (let t = at(0); t < at(24); t += 7_000) for (const s of SHOPS) {
    const line = customersAt(s.id, t);
    if (!isOpen(s.id, t)) assert.equal(line.length, 0);
    assert.deepEqual(line.map((c) => c.place), line.map((_, i) => i));
    most = Math.max(most, line.length);
    sum += line.length;
  }
  assert.ok(most >= 2 && most <= 3 && sum > 0, `${most} at most`);
});
