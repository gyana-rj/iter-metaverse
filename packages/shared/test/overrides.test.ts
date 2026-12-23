import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BOUNDS, PROJECTION, type Vec2 } from '../src/index.ts';

const dir = mkdtempSync(join(tmpdir(), 'iter-map-'));
after(() => rmSync(dir, { recursive: true }));

const lngLat = ([x, z]: Vec2) => [
  PROJECTION.lng + x / (111320 * Math.cos((PROJECTION.lat * Math.PI) / 180) * PROJECTION.scale),
  PROJECTION.lat - z / (110574 * PROJECTION.scale),
];
const feature = (properties: object, corners: Vec2[], swap = false) => {
  const ring = [...corners, corners[0]!].map(lngLat).map((c) => (swap ? c.reverse() : c));
  return { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } };
};
const rect = (x: number, z: number, w: number, d: number): Vec2[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
let run = 0;
function convert(features: object[]) {
  const input = join(dir, `in${++run}.geojson`), out = join(dir, `out${run}.ts`);
  writeFileSync(input, JSON.stringify({ type: 'FeatureCollection', features }));
  const script = fileURLToPath(new URL('../../../scripts/convert-map.ts', import.meta.url));
  return { ...spawnSync(process.execPath, [script, input, out], { encoding: 'utf8' }), out };
}

test('overrides move, resize and add buildings, and grow the map', async () => {
  const r = convert([
    feature({ name: 'BH-3', levels: 7 }, rect(180, -100, 12, 20)), // outside the default bounds
    feature({ name: 'ITER Boys Hostel 2' }, rect(70, -120, 20, 12)), // OSM building, by its OSM name
    feature({ name: 'LH-3', kind: 'ladies', levels: 3 }, rect(45, -112, 10, 12)), // where BH-3 used to be
    feature({ name: 'BH-4' }, rect(44, -92, 10, 12)), // 8 m clear of LH-3
    feature({ name: 'BH-9' }, rect(84, 118, 17, 14)), // touches BH-8: a warning, not a failure
  ]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /BH-9 overlaps BH-8/);
  const m = (await import(pathToFileURL(r.out).href)) as typeof import('../src/campusLayout.ts');
  const get = (label: string) => m.BUILDINGS.filter((b) => b.label === label);
  assert.equal(get('BH-3').length, 1);
  assert.deepEqual([get('BH-3')[0]!.bounds, get('BH-3')[0]!.levels, get('BH-3')[0]!.overridden], [[180, -100, 192, -80], 7, true]);
  assert.deepEqual(get('BH-2')[0]!.bounds, [70, -120, 90, -108]);
  assert.deepEqual([get('LH-3')[0]!.kind, get('LH-3')[0]!.levels], ['ladies', 3]);
  assert.ok(m.ZONES.some((z) => z.id === 'lh-3' && z.travel));
  assert.ok(m.BOUNDS[2] > 192 && m.BOUNDS[2] > BOUNDS[2]);
});

test('bad overrides are refused with a reason', () => {
  const bad = (f: object, why: RegExp) => { const r = convert([f]); assert.notEqual(r.status, 0); assert.match(r.stderr, why); };
  bad(feature({ name: 'BH-3' }, rect(45, -118, 11, 20), true), /longitude, latitude/);
  bad(feature({ name: 'BH-33' }, rect(45, -118, 11, 20)), /matches no building/);
  bad(feature({ name: 'BH-3', levels: 0 }, rect(45, -118, 11, 20)), /levels/);
});
