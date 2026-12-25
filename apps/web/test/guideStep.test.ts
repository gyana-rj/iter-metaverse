import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guideStep } from '../src/guideStep.ts';

test('the guide hides in a match, on a scooter and in a race, then shows the same step again', () => {
  const free = { myId: 7, riding: false, futsal: { slots: [{ id: 3 }, { id: -1 }] }, race: { racers: [{ id: 3 }] } };
  for (const guide of [0, 1, 2, 3]) {
    const idle = { ...free, guide };
    assert.equal(guideStep(idle), guide, 'other people playing does not hide it');
    assert.equal(guideStep({ ...idle, futsal: { slots: [{ id: 7 }] } }), null);
    assert.equal(guideStep({ ...idle, riding: true }), null);
    assert.equal(guideStep({ ...idle, race: { racers: [{ id: 7 }] } }), null);
    assert.equal(guideStep(idle), guide);
  }
  assert.equal(guideStep({ ...free, guide: null }), null, 'a finished guide stays finished');
});
