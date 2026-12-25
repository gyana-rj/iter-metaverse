import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { CAMP, CAMP_ITEMS, FIRE_BURNS_MS, GUITAR_REST, LOG_FUEL, TREES, WOODPILE, isBlocked, moveWithCollision, woodsHeight } from '@iter/shared';
import { Camp } from '../src/camp.ts';
import { startServer } from '../src/index.ts';
import { player, sleep } from './player.ts';

const at = (id: number, x: number, z: number) => ({ id, x, z }), pile = (id = 1) => at(id, WOODPILE.x - 0.8, WOODPILE.z), fire = (id = 1) => at(id, CAMP.x + 1.4, CAMP.z + 1.4);

describe('the camp', () => {
  test('is level, free of trees, solid where it looks solid, and can be walked into from the loop', () => {
    assert.ok(TREES.every((t) => Math.hypot(t.x - CAMP.x, t.z - CAMP.z) > CAMP.r));
    for (let a = 0; a < 6.3; a += 0.4) for (const r of [1, 3, 5, 6]) assert.ok(Math.abs(woodsHeight(CAMP.x + Math.cos(a) * r, CAMP.z + Math.sin(a) * r) - CAMP.y) < 0.08);
    for (const i of CAMP_ITEMS) assert.equal(isBlocked(CAMP.x + i.dx, CAMP.z + i.dz, CAMP.y, 0.1), !!i.solid || i.model === 'speaker', i.model);
    const p = { x: 1947.8, y: CAMP.y, z: 18.8 };
    for (const [x, z] of [[1951, 20.7], [1954.8, 22], [CAMP.x - 1.4, CAMP.z - 1.4]] as const) for (let n = 0; n < 60; n++) { const d = Math.hypot(x - p.x, z - p.z); if (d > 0.05) moveWithCollision(p, ((x - p.x) / d) * Math.min(d, 0.12), ((z - p.z) / d) * Math.min(d, 0.12)); }
    assert.ok(Math.hypot(p.x - CAMP.x, p.z - CAMP.z) < 2.1, `stopped at ${p.x}, ${p.z}`);
    assert.ok(!isBlocked(GUITAR_REST.x + 0.9, GUITAR_REST.z, CAMP.y));
  });

  test('the fire burns down in ten minutes, never below nothing, and a log helps it', () => {
    const c = new Camp();
    assert.equal(c.fuelAt(0), 1);
    assert.ok(Math.abs(c.fuelAt(FIRE_BURNS_MS / 2) - 0.5) < 1e-9);
    assert.equal(c.fuelAt(FIRE_BURNS_MS * 3), 0);
    assert.ok(c.takeLog(pile()) && !c.takeLog(pile()), 'one log each');
    assert.ok(!c.feed(pile(), FIRE_BURNS_MS * 3), 'too far from the fire');
    assert.ok(c.feed(fire(), FIRE_BURNS_MS * 3) && !c.feed(fire(), FIRE_BURNS_MS * 3), 'a log burns once');
    assert.equal(c.fuelAt(FIRE_BURNS_MS * 3), LOG_FUEL);
    for (let i = 0; i < 9; i++) { c.takeLog(pile()); c.feed(fire(), FIRE_BURNS_MS * 3); }
    assert.equal(c.fuelAt(FIRE_BURNS_MS * 3), 1, 'never more than full');
  });
});

describe('the camp on the server', async () => {
  const server = await startServer({ port: 0 });
  after(() => server.close());

  test('everyone in the woods sees who carries a log and the fire grow; leaving drops it', async () => {
    const [a, b, c] = await Promise.all(['Asha', 'Bibhu', 'Chitra'].map((n) => player(server.port, n, 'camp-a')));
    await Promise.all([a!.enter(), b!.enter()]);
    await b!.wait('camp', (m) => !m.camp.held.length);
    a!.send({ t: 'camp', act: 'log' });
    await sleep(60);
    assert.ok(!b!.log.some((m) => m.t === 'camp' && m.camp.held.length), 'the pile is far away');
    for (const [x, z] of [[1935, 24.5], [1947.6, 19], [1951, 20.7], [1950.9, 24.3]] as const) await a!.go(x, z);
    a!.send({ t: 'camp', act: 'log' });
    await b!.wait('camp', (m) => m.camp.held.some(([id, thing]) => id === a!.id && thing === 'log'));
    for (const [x, z] of [[1952.2, 21.6], [CAMP.x - 1.4, CAMP.z - 1.4]] as const) await a!.go(x, z);
    a!.send({ t: 'camp', act: 'feed' });
    await b!.wait('camp', (m) => m.camp.fuel > 0.99 && !m.camp.held.length && b!.log.indexOf(m) > b!.log.findIndex((o) => o.t === 'camp' && o.camp.held.length > 0));
    assert.ok(!c!.log.some((m) => m.t === 'camp'), 'nobody on campus is told');
    for (const [x, z] of [[1951, 20.7], [1950.9, 24.3]] as const) await a!.go(x, z);
    a!.send({ t: 'camp', act: 'log' });
    await sleep(80);
    const holding = b!.log.length;
    a!.ws.close();
    await b!.wait('camp', (m) => b!.log.indexOf(m) >= holding && !m.camp.held.length);
    b!.ws.close(); c!.ws.close();
  });
});
