import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HAIR_STYLES, ProfileSchema, SKIN_TONES } from '../src/index.ts';

const old = { name: 'Asha', badge: "CSE '27", hostel: 'BH-1', color: '#e4572e' };

test('a profile saved before hair and skin existed gets defaults', () => {
  const p = ProfileSchema.parse(old);
  assert.equal(p.hair, 'short');
  assert.ok(SKIN_TONES.includes(p.skin));
});

test('every hair style and skin tone is accepted, anything else is not', () => {
  for (const hair of HAIR_STYLES) for (const skin of SKIN_TONES) assert.deepEqual(ProfileSchema.parse({ ...old, hair, skin }), { ...old, hair, skin });
  for (const bad of [{ hair: 'mohawk' }, { skin: '#00ff00' }, { hair: 3 }, { skin: null }]) assert.ok(!ProfileSchema.safeParse({ ...old, ...bad }).success);
});
