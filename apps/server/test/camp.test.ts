import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { BURNT_MS, CAMP, CAMP_ITEMS, CAMP_SAFE, FIRE_BURNS_MS, GOLDEN_MS, GUITAR_REST, LOG_FUEL, SEATS, TREES, WOODPILE, freeSeat, isBlocked, mayScare, moveWithCollision, woodsHeight, type CampAct } from '@iter/shared';
import { Camp } from '../src/camp.ts';
import { startServer } from '../src/index.ts';
import { Profiles } from '../src/profiles.ts';
import { player, sleep } from './player.ts';

type P = Awaited<ReturnType<typeof player>>;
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
    const c = new Camp(), late = FIRE_BURNS_MS * 3;
    assert.equal(c.fuelAt(0), 1);
    assert.ok(Math.abs(c.fuelAt(FIRE_BURNS_MS / 2) - 0.5) < 1e-9);
    assert.equal(c.fuelAt(late), 0);
    assert.ok(c.act(pile(), 'log', 0, late) && !c.act(pile(), 'log', 0, late), 'one log each');
    assert.ok(!c.act(pile(), 'feed', 0, late), 'too far from the fire');
    assert.ok(c.act(fire(), 'feed', 0, late) && !c.act(fire(), 'feed', 0, late), 'a log burns once');
    assert.equal(c.fuelAt(late), LOG_FUEL);
    for (let i = 0; i < 9; i++) { c.act(pile(), 'log', 0, late); c.act(fire(), 'feed', 0, late); }
    assert.equal(c.fuelAt(late), 1, 'never more than full');
  });

  test('nothing frightening may happen within 25 m of the fire', () => {
    assert.ok(CAMP_SAFE >= 25);
    for (let a = 0; a < 6.3; a += 0.3) {
      assert.ok(!mayScare(CAMP.x + Math.cos(a) * 24.9, CAMP.z + Math.sin(a) * 24.9));
      assert.ok(mayScare(CAMP.x + Math.cos(a) * 25.1, CAMP.z + Math.sin(a) * 25.1));
    }
    assert.ok(!mayScare(0, 0), 'nor on campus');
  });

  test('twelve seats, each beside the next, with room to stand up', () => {
    assert.equal(SEATS.length, 12);
    for (const [i, s] of SEATS.entries()) {
      assert.ok(!isBlocked(s.standX, s.standZ, CAMP.y, 0.3), `seat ${i} has room in front`);
      assert.ok(isBlocked(s.x, s.z, CAMP.y, 0.05), `seat ${i} is on a bench`);
      const next = SEATS[(i + 1) % 12]!;
      assert.ok(Math.hypot(next.x - s.x, next.z - s.z) < 2.9);
      assert.equal(freeSeat({ x: s.standX, z: s.standZ }, []), i);
      assert.notEqual(freeSeat({ x: s.standX, z: s.standZ }, SEATS.map((_, k) => Number(k === i))), i);
    }
  });
});

/** `n` people sitting next to each other, from seat 0. */
function circle(n: number) {
  const c = new Camp(), people = new Map(SEATS.slice(0, n).map((s, i) => [i + 1, at(i + 1, s.standX, s.standZ)]));
  c.tick(0, people);
  for (const [id, p] of people) { assert.ok(c.act(p, 'sit', id - 1, 0)); Object.assign(p, { x: SEATS[id - 1]!.x, z: SEATS[id - 1]!.z }); }
  c.events.length = 0;
  const act = (id: number, what: CampAct, k = 0, now = 0) => c.act(people.get(id)!, what, k, now);
  return { c, people, act };
}
const took = (c: Camp) => c.events.splice(0);

describe('friends at the camp', () => {
  test('one person per seat; standing up, leaving and walking off free it', () => {
    const { c, people, act } = circle(2), late = at(9, SEATS[0]!.standX, SEATS[0]!.standZ);
    assert.ok(!c.act(late, 'sit', 0, 0), 'taken');
    assert.ok(!c.act(late, 'sit', 6, 0), 'too far away');
    assert.ok(!act(1, 'sit', 2), 'already sitting');
    assert.ok(act(1, 'stand'));
    assert.deepEqual(took(c), [{ e: 'place', id: 1, x: SEATS[0]!.standX, z: SEATS[0]!.standZ, yaw: SEATS[0]!.yaw }]);
    assert.ok(c.act(late, 'sit', 0, 0));
    assert.ok(c.leave(9, 0) && c.seatOf(9) < 0);
    people.delete(2);
    assert.ok(c.tick(1, people));
    assert.deepEqual(c.state(1).seats, SEATS.map(() => 0));
    assert.ok(!c.act(late, 'chai', 0, 0), 'chai is for people who sit');
  });

  test('a marshmallow is raw, golden or burnt by its time over the fire', () => {
    for (const [ms, n] of [[3000, 0], [GOLDEN_MS + 500, 1], [BURNT_MS + 500, 2]] as const) {
      const { c, act } = circle(1);
      act(1, 'stick'); act(1, 'over', 0, 100); assert.ok(act(1, 'out', 0, 100 + ms));
      const ev = took(c);
      assert.deepEqual(ev[0], { e: 'deed', id: 1, what: 'out', n });
      assert.equal(ev.some((e) => e.e === 'award' && e.feat === 'marshmallow'), n === 1);
      assert.ok(act(1, 'eat', 0, 200 + ms) && !c.held.has(1));
    }
    const { c, act } = circle(1); // twice over the fire adds up
    act(1, 'stick'); act(1, 'over', 0, 1000); act(1, 'out', 0, 5000); act(1, 'over', 0, 9000); act(1, 'out', 0, 13_000);
    assert.equal(c.state(20_000).held[0]!.cook, 8000);
  });

  test('things go to a neighbour with empty hands, and only one person has the guitar', () => {
    const { c, act } = circle(4);
    assert.ok(act(1, 'guitar') && !act(2, 'guitar'));
    assert.ok(!act(2, 'strum'));
    assert.ok(!act(1, 'strum', 6), 'there are six chords');
    act(2, 'chai');
    assert.ok(!act(1, 'pass'), 'the neighbour has a cup, and seat 12 is empty');
    act(2, 'down');
    assert.ok(act(1, 'pass'));
    act(2, 'strum', 3);
    assert.deepEqual(took(c), [{ e: 'deed', id: 2, what: 'strum', n: 3 }]);
    act(3, 'stick'); act(3, 'over', 0, 1000);
    assert.ok(act(3, 'pass', 0, 6000));
    assert.deepEqual(c.state(9000).held.find((h) => h.id === 4), { id: 4, thing: 'stick', cook: 5000, over: false }, 'it stops cooking in the hand');
    act(2, 'down');
    assert.ok(act(1, 'guitar'), 'free again once put down');
  });

  test('cheers clinks only with a neighbour who raised a cup just before', () => {
    const { c, act } = circle(3), clinks = () => took(c).filter((e) => e.e === 'deed' && e.what === 'clink');
    for (const id of [1, 2, 3]) act(id, 'chai');
    act(1, 'cheers', 0, 0); act(3, 'cheers', 0, 100);
    assert.equal(clinks().length, 0, 'not next to each other');
    act(2, 'cheers', 0, 200);
    assert.equal(clinks().length, 1);
    act(1, 'cheers', 0, 9000); act(2, 'cheers', 0, 13_000);
    assert.equal(clinks().length, 0, 'too late');
  });

  test('a party needs half the camp, stops the same way, and survives people leaving', () => {
    const { c, people, act } = circle(5);
    people.set(6, at(6, CAMP.x - 6, CAMP.z)); // standing at the edge
    people.set(7, at(7, CAMP.x - 30, CAMP.z)); // somewhere in the woods
    c.tick(0, people);
    assert.ok(!c.act(people.get(6)!, 'party', 1, 0), 'only someone sitting can suggest it');
    act(1, 'party', 1);
    assert.deepEqual(c.state(0).vote, { ids: [1], need: 3, track: 1 });
    assert.ok(!act(1, 'agree') && !c.act(people.get(7)!, 'agree', 0, 0));
    c.act(people.get(6)!, 'agree', 0, 0);
    assert.ok(!c.partyOn());
    act(2, 'agree', 0, 500);
    assert.deepEqual(c.state(2500).party, { track: 1, ms: 2000 });
    assert.ok(act(3, 'track', 2, 3000));
    act(1, 'party'); act(2, 'agree');
    for (const id of [3, 4]) people.delete(id);
    assert.ok(c.tick(4000, people) && !c.partyOn(), 'four are left, so two are half');
    act(1, 'party', 0, 5000);
    assert.ok(c.tick(70_000, people) && !c.state(70_000).vote, 'a suggestion does not wait for ever');
  });

  test('a story counts for whoever sat through it, once it was told', () => {
    const { c, people, act } = circle(3), stories = () => took(c).flatMap((e) => (e.e === 'award' ? [e.id] : []));
    assert.ok(act(1, 'story', 0, 0) && !act(2, 'story', 0, 0));
    c.tick(0, people);
    act(3, 'stand', 0, 20_000); c.tick(20_000, people);
    act(1, 'down', 0, 40_000);
    assert.deepEqual(stories(), [], 'nothing was said');
    act(1, 'story', 0, 50_000); c.told(1); c.told(2); c.tick(50_000, people);
    assert.ok(act(1, 'stand', 0, 81_000), 'standing up ends it');
    assert.deepEqual(stories(), [2]);
    assert.equal(c.state(81_000).story, 0);
  });

  test('a photo is taken five seconds later, and not twice at once', () => {
    const { c, people, act } = circle(1);
    assert.ok(act(1, 'photo', 0, 0) && !act(1, 'photo', 0, 1000));
    assert.equal(c.state(1000).photo, 4000);
    assert.ok(!c.tick(4900, people) && c.tick(5000, people));
    assert.equal(c.state(5000).photo, 0);
  });

  test('a golden marshmallow and a story each earn 5 XP once a day', () => {
    const p = new Profiles(), who = { name: 'Asha', hostel: 'BH-1' as const }, day = 86_400_000;
    for (let i = 0; i < 3; i++) for (const feat of ['marshmallow', 'story'] as const) p.award('k', who, feat, day * 9);
    assert.equal(p.progress('k', day * 9).xp, 10);
    p.award('k', who, 'story', day * 10);
    assert.equal(p.progress('k', day * 10).xp, 15);
  });
});

describe('the camp on the server', { concurrency: true }, async () => {
  const server = await startServer({ openGate: true, port: 0 });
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
    await b!.wait('camp', (m) => m.camp.held.some((h) => h.id === a!.id && h.thing === 'log'));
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

  test('sitting, a party joined halfway, and dropping out with a cup in hand', async () => {
    const token = 'c'.repeat(32), a = await player(server.port, 'Asha', 'camp-b', token), late = await player(server.port, 'Late', 'camp-b');
    await a.enter();
    const seat = SEATS.findIndex((s) => s.x < CAMP.x - 2.4), s = SEATS[seat]!;
    for (const [x, z] of [[1935, 24.5], [1947.6, 19], [1952.2, 21.6], [s.standX, s.standZ]] as const) await a.go(x, z);
    a.send({ t: 'camp', act: 'sit', n: seat });
    await a.moved((m) => Math.hypot(m.x - s.x, m.z - s.z) < 0.01);
    const before = a.log.length;
    a.send({ t: 'move', ...a.at, x: a.at.x + 0.2, yaw: 0, anim: 1 });
    a.send({ t: 'emote', id: 6 }); // no party yet
    a.send({ t: 'camp', act: 'chai' });
    a.send({ t: 'camp', act: 'party', n: 2 });
    await a.wait('camp', (m) => m.camp.party?.track === 2 && m.camp.held[0]?.thing === 'cup');
    assert.ok(!a.log.slice(before).some((m) => m.t === 'emote' || m.t === 'correct'), 'sitting people stay put');
    await late.enter();
    const seen = await late.wait('camp');
    await late.wait('snap', (m) => m.rows.some(([id, x, , , , anim]) => id === a.id && Math.abs(x - s.x) < 0.02 && anim === 0));
    assert.ok(seen.camp.party && seen.camp.party.ms > 1000, 'whoever comes later hears it from the same bar');
    assert.equal(seen.camp.seats[seat], a.id);
    a.ws.close();
    await late.wait('camp', (m) => !m.camp.held.length && !m.camp.seats[seat] && !m.camp.party);
    const back = await player(server.port, 'Asha', 'camp-b', token);
    assert.ok(Math.hypot(back.at.x - s.standX, back.at.z - s.standZ) < 0.01, 'comes back in front of the seat');
    back.ws.close(); late.ws.close();
  });

  test('camp messages reach only people at the camp who have not muted the speaker, and stop when you walk away', async () => {
    const [a, b, far, campus] = await Promise.all(['Asha', 'Bibhu', 'Far', 'Campus'].map((n) => player(server.port, n, 'camp-c'))) as [P, P, P, P];
    await Promise.all([a.enter(), b.enter(), far.enter()]);
    const say = (p: P, text: string, camp = true) => p.send({ t: 'chat', text, camp }), heard = (p: P, text: string) => p.log.some((m) => m.t === 'chat' && m.text === text);
    say(a, 'too early');
    await a.wait('error', (m) => m.code === 'invalid');
    await Promise.all([a, b].map(async (p) => { for (const [x, z] of [[1935, 24.5], [1947.6, 19]] as const) await p.go(x, z); }));
    say(a, 'hello camp');
    assert.ok((await b.wait('chat', (m) => m.text === 'hello camp')).camp);
    say(a, 'hello all', false);
    await Promise.all([b, far, campus].map((p) => p.wait('chat', (m) => m.text === 'hello all' && !m.camp)));
    b.send({ t: 'mute', id: a.id, on: true });
    await b.wait('muted', (m) => m.ids.includes(a.id));
    say(a, 'while muted');
    a.send({ t: 'camp', act: 'react', n: 1 });
    await a.wait('chat', (m) => m.text === 'while muted');
    await far.wait('deed', (m) => m.what === 'react');
    b.send({ t: 'mute', id: a.id, on: false });
    await b.wait('muted', (m) => !m.ids.length && b.log.indexOf(m) > b.log.findIndex((o) => o.t === 'muted' && o.ids.includes(a.id)));
    say(a, 'g a n d u');
    await a.wait('error', (m) => m.code === 'words');
    await b.go(1935, 24.5);
    say(a, 'after you left');
    await a.wait('chat', (m) => m.text === 'after you left');
    say(b, 'can you hear me'); // from too far away
    await b.wait('error', (m) => m.code === 'invalid');
    for (let i = 0; i < 6; i++) say(a, `quick ${i}`);
    await a.wait('error', (m) => m.code === 'rate');
    assert.ok(!heard(b, 'while muted') && !b.log.some((m) => m.t === 'deed') && !heard(b, 'after you left'));
    for (const p of [far, campus]) assert.ok(!heard(p, 'hello camp') && !heard(p, 'while muted') && !heard(p, 'g a n d u'));
    assert.ok(!heard(a, 'can you hear me') && !heard(a, 'too early'));
    for (const p of [a, b, far, campus]) p.ws.close();
  });
});
