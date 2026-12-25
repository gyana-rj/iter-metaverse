import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLACES, SIZE, wallLight } from '../src/world/bakedLight.ts';

test('baked light: ground and walls each get their own part of the picture', () => {
  for (const p of PLACES) {
    const rects = [{ u: p.u, v: p.v, w: (p.x1 - p.x0) * p.scale, h: (p.z1 - p.z0) * p.scale }, ...p.walls.map((w) => ({ u: w.u, v: w.v, w: w.f.len * p.scale, h: w.h * p.scale }))];
    assert.ok(p.walls.length > 2 && p.scale > 8, `${p.name}: ${p.walls.length} walls at ${p.scale} pixels a metre`);
    rects.forEach((a, i) => {
      assert.ok(a.u >= 0 && a.v >= 0 && a.u + a.w <= SIZE && a.v + a.h <= SIZE);
      for (const b of rects.slice(i + 1)) assert.ok(a.u + a.w <= b.u || b.u + b.w <= a.u || a.v + a.h <= b.v || b.v + b.h <= a.v, `${p.name}: two parts overlap`);
    });
  }
});

test('baked light: a point on a wall finds its own light, and one away from the walls finds none', () => {
  PLACES.forEach((p, i) => {
    for (const { f, u, v, h } of p.walls) {
      const nx = Math.sin(f.yaw), nz = Math.cos(f.yaw), [a, b, at] = wallLight(f.x + nx * 0.1, h / 2, f.z + nz * 0.1, nx, nz);
      assert.equal(at, i);
      assert.ok(Math.abs(a * SIZE - (u + (f.len / 2) * p.scale)) < 0.01 && Math.abs(b * SIZE - (v + (h / 2) * p.scale)) < 0.01);
    }
  });
  assert.equal(wallLight(0, 2, 0)[2], -1);
});
