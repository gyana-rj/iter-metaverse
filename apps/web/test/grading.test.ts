import assert from 'node:assert/strict';
import { test } from 'node:test';
import { graded, lut, showGrade } from '../src/world/grading.ts';

test('grading: keeps black, white and the order of greys, and every table is filled', () => {
  const look = { contrast: 0.28, colour: 1.1, shadow: [-0.014, 0.002, 0.026], light: [0.03, 0.006, -0.03] } as const;
  assert.deepEqual(graded([0, 0, 0], look), [0, 0, 0]);
  assert.ok(graded([1, 1, 1], look).every((v) => v > 0.999));
  for (let i = 1, was = 0; i <= 64; i++) { const v = graded([i / 64, i / 64, i / 64], look)[1]; assert.ok(v > was); was = v; }
  const read = (r: number, g: number, b: number) => [...(lut.image.data as Uint8Array).slice((r + g * 16 + b * 256) * 4, (r + g * 16 + b * 256) * 4 + 4)];
  const seen = (['day', 'evening', 'woods'] as const).map((k) => { showGrade(k); assert.deepEqual(read(15, 15, 15), [255, 255, 255, 0]); return read(12, 5, 3).join(); });
  assert.equal(new Set(seen).size, 3);
});
