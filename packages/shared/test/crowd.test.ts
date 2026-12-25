import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILDINGS, CAFETERIA, CROWD_HOURS, type Person, crowdPlan, groundAt, groupsAt, isBlocked, istStart, peopleIn } from '../src/index.ts';

const DAY = 20812, SUNDAY = 20814; // Friday 25 and Sunday 27 December 2026
const at = (h: number, m: number, day = DAY) => istStart(day) + (h * 60 + m) * 60_000;
const people = (now: number) => { const out: Person[] = []; return out.slice(0, peopleIn(groupsAt(now), now, out)); };
/** Inside a building behind its door, or up the road beyond the edge of the map. */
const hidden = (p: { x: number; z: number }, step = 0.6) => p.z < -140 || BUILDINGS.some(({ sign: s }) => { const dx = p.x - s.x, dz = p.z - s.z, out = dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw); return out < step && Math.hypot(dx, dz) < 5; });

test('the campus fills and empties by the clock, and Sundays are quiet', () => {
  const much = (day: number, ...[a, b]: [number, number][]) => { let sum = 0; for (let i = 0; i < 6; i++) sum += people(at(a![0], a![1], day) + ((at(b![0], b![1], day) - at(a![0], a![1], day)) * i) / 5).length; return sum / 6; };
  const table = [[[8, 36], [9, 12], 34, 46], [[9, 30], [12, 50], 8, 16], [[13, 1], [13, 44], 74, 88], [[14, 10], [16, 50], 8, 16], [[17, 5], [18, 28], 30, 40], [[21, 20], [23, 50], 0, 2]] as const;
  for (const [a, b, least, most] of table) {
    const n = much(DAY, [...a], [...b]), s = much(SUNDAY, [...a], [...b]);
    assert.ok(n >= least && n <= most, `${a} to ${b}: ${n}`);
    assert.ok(s <= n * 0.35 + 1, `${a} to ${b} on Sunday: ${s} of ${n}`);
  }
  assert.ok(people(at(12, 59)).length > 40, 'they are out of class before one');
  assert.ok(people(at(13, 59)).length < 12, 'and back in by two');
});

test('everybody sees the same crowd, whenever they ask', () => {
  const now = at(13, 20), first = JSON.stringify(people(now));
  for (let i = 0; i < CROWD_HOURS.length; i++) crowdPlan(DAY + 1, i); // pushes the plan out of the cache
  assert.equal(JSON.stringify(people(now)), first);
});

test('nobody walks through walls, jumps, or comes and goes in the open, and no two share a place', () => {
  for (const [from, to] of [[at(8, 30), at(8, 50)], [at(12, 55), at(13, 8)], [at(13, 40), at(14, 2)], [at(17, 0), at(17, 25)]] as const) {
    let before = new Map<number, { x: number; z: number }>(), pairs = 0, checked = 0;
    for (let now = from; now < to; now += 1000) {
      const here = people(now), next = new Map(here.map((p) => [p.id, { x: p.x, z: p.z }]));
      for (const p of here) {
        const was = before.get(p.id), text = `${p.doing} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}, ${new Date(now).toISOString()}`;
        if (was) assert.ok(Math.hypot(p.x - was.x, p.z - was.z) < 3.6, `jumped: ${text}`);
        else if (now > from) assert.ok(hidden(p), `appeared: ${text}`);
        // They climb over the bench to sit at a table, as everybody does.
        if (p.speed && !hidden(p) && !CAFETERIA.tables.some((t) => Math.hypot(p.x - t.x, p.z - t.z) < 1.6)) assert.ok(!isBlocked(p.x, p.z, groundAt(p.x, p.z, 0.6), 0.08), `in a wall: ${text}`);
      }
      for (const [id, p] of before) if (!next.has(id)) assert.ok(hidden(p, 2.2), `vanished at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
      if (now % 10_000 === from % 10_000) for (const [i, p] of here.entries()) for (const q of here.slice(i + 1)) { checked++; if (!p.speed && !q.speed && Math.hypot(p.x - q.x, p.z - q.z) < 0.3) pairs++; }
      before = next;
    }
    assert.ok(pairs <= checked / 5000, `${pairs} times two stood in one place`);
  }
});

test('friends are dressed differently', () => {
  for (const g of crowdPlan(DAY, 4)) assert.equal(new Set(g.members.map((m) => m.look.cloth)).size, g.members.length);
});
