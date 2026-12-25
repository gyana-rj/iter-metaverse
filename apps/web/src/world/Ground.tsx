import { AREAS, BOUNDS, BUILDINGS, CAFETERIA, GARDEN, OUTSIDE, ROADS, lineDistance } from '@iter/shared';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { contains, flatPolygon, merge, ribbon, tiledBox, tint } from './geo.ts';
import { BUMP } from './facades.ts';
import { groundMap } from './groundMap.ts';
import { groundMaterial } from './groundMaterial.ts';
import { LAWNS, PAD, WAYS } from './lawns.ts';
import { random, relief, repeat, surface } from './labels.ts';
import { levelled, scan } from './textures.ts';

/** Staggered blocks sunk into a second colour, `size` tiles to the surface's own unit. */
function tiles(block: string, gap: string, size: number) {
  return repeat(surface(512, 512, (c, r) => {
    const rnd = random(31);
    c.fillStyle = gap;
    c.fillRect(0, 0, 512, 512);
    r.fillStyle = relief(0.3, 1);
    r.fillRect(0, 0, 512, 512);
    for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) {
      const x = i * 128 + (j % 2) * 64 + 7, y = j * 64 + 7;
      c.globalAlpha = 0.84 + ((i * 5 + j * 3 + 8) % 4) * 0.05;
      c.fillStyle = block;
      c.fillRect(x, y, 114, 50);
      r.fillStyle = relief(0.6, 0.8);
      r.fillRect(x, y, 114, 50);
      r.fillStyle = relief(0.75, 0.72);
      r.fillRect(x + 4, y + 4, 106, 42);
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 5000; i++) { c.fillStyle = i % 2 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'; c.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
  }), size, size);
}

/** Keeps the middle joint out of a road's rounded end. */
function plain(g: THREE.CircleGeometry) {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, 0.15 + uv.getX(i) * 0.3);
  return g;
}

const KERB = 0.7;
const PAVED = [CAFETERIA.plaza, ...AREAS.map((a) => a.polygon)];
/** Gate avenue, roundabout, library loop and the garden loop keep their painted kerbs. Every other road has bare concrete ones. */
const MAIN_ROADS = new Set(['way/703807030', 'way/1204814915', 'way/703807040', 'way/703807041', 'way/703807039', 'way/703807033', 'way/703807038', 'way/872882948']);
const BLUE = new THREE.Color('#3f78ab'), WHITE = new THREE.Color('#d9d5ca'), BARE = new THREE.Color('#a39c90');

/** Kerb stones along every road, skipped wherever another road joins. Bare ones are twice as long. */
function kerbs() {
  const stones: { x: number; z: number; yaw: number; len: number; color: THREE.Color }[] = [], rnd = random(3);
  for (const r of ROADS.filter((q) => q.kind === 'road')) for (const side of [-1, 1]) {
    const painted = MAIN_ROADS.has(r.id), len = painted ? KERB : KERB * 2;
    let n = 0;
    for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1]!, [bx, bz] = r.points[i]!;
      const run = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / run, dz = (bz - az) / run;
      for (let d = len / 2; d < run; d += len, n++) {
        const off = side * (r.width / 2 + 0.12);
        const x = ax + dx * d - dz * off, z = az + dz * d + dx * off;
        if (WAYS.some((o) => o !== r && lineDistance(x, z, o.points) < o.width / 2 + 0.15) || lineDistance(x, z, r.points) < r.width / 2) continue;
        if (PAVED.some((p) => contains(p, x, z))) continue;
        stones.push({ x, z, yaw: -Math.atan2(dz, dx) + (rnd() - 0.5) * 0.03, len, color: (painted ? (n % 2 ? WHITE : BLUE) : BARE).clone().multiplyScalar(0.86 + rnd() * 0.24) });
      }
    }
  }
  return stones;
}

/** A metre of kerb with worn-off top edges. */
const kerbStone = () => new THREE.ExtrudeGeometry(new THREE.Shape([[-0.12, -0.02], [0.12, -0.02], [0.12, 0.13], [0.07, 0.19], [-0.07, 0.19], [-0.12, 0.13]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.98, bevelEnabled: false }).translate(0, 0, -0.49).rotateY(Math.PI / 2);

/** Chips the paint off down to bare concrete, most of all along the top edges, and lets dust gather at the foot. */
function chipped(shader: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, { grain: { value: scan('dry') }, level: { value: levelled('dry') }, bare: { value: BARE }, dust: { value: new THREE.Color('#a58c6c') } });
  shader.vertexShader = `varying vec3 vKerb;\nvarying float vTop;\n${shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vKerb = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
    vTop = position.y;`)}`;
  shader.fragmentShader = `varying vec3 vKerb; varying float vTop; uniform sampler2D grain; uniform vec3 level; uniform vec3 bare; uniform vec3 dust;\n${shader.fragmentShader.replace('#include <color_fragment>', `
    vec2 q = vKerb.xz * 0.7 + vKerb.y * 1.3;
    float fine = dot( texture2D( grain, q ).rgb * level, vec3( 0.333 ) ), broad = dot( texture2D( grain, q * 0.17 ).rgb * level, vec3( 0.333 ) );
    float edge = 1.0 - smoothstep( 0.0, 0.03, abs( vTop - 0.16 ) );
    float chip = smoothstep( 1.08, 0.9, fine * 0.6 + broad * 0.6 - edge * 0.22 - 0.04 );
    diffuseColor.rgb = mix( vColor.rgb, bare, chip * 0.85 ) * ( 0.75 + 0.25 * fine );
    diffuseColor.rgb = mix( diffuseColor.rgb, dust, smoothstep( 0.09, 0.0, vTop ) * 0.55 );`)}`;
}

function Kerbs() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const stones = useMemo(kerbs, []), stone = useMemo(kerbStone, []);
  useLayoutEffect(() => {
    const m = ref.current!, o = new THREE.Object3D();
    stones.forEach((s, i) => {
      o.position.set(s.x, 0, s.z);
      o.rotation.y = s.yaw;
      o.scale.x = s.len;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, s.color);
    });
    m.computeBoundingSphere();
  }, [stones]);
  return (
    <instancedMesh ref={ref} args={[stone, undefined, stones.length]} receiveShadow>
      <meshStandardMaterial roughness={0.85} onBeforeCompile={chipped} />
    </instancedMesh>
  );
}

export function Ground() {
  const high = useStore((s) => s.quality === 'high');
  const [x0, z0, x1, z1] = BOUNDS, w = x1 - x0, d = z1 - z0;
  const g = useMemo(() => ({
    road: merge(ROADS.filter((r) => r.kind === 'road').flatMap((r) => [
      ribbon(r.points, r.width, 0.035),
      // Round ends fill the wedge where two roads meet at an angle.
      ...[r.points[0]!, r.points.at(-1)!].map(([x, z]) => plain(new THREE.CircleGeometry(r.width / 2, 16)).rotateX(-Math.PI / 2).translate(x, 0.03, z)),
    ]).concat(BUILDINGS.map((b) => {
      const cx = (b.bounds[0] + b.bounds[2]) / 2, cz = (b.bounds[1] + b.bounds[3]) / 2;
      // Paved skirt: push each corner 1.6 m away from the middle.
      const skirt = flatPolygon(b.polygon.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / l) * 1.6, z + ((z - cz) / l) * 1.6] as const; }), -0.02);
      const uv = skirt.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 5, uv.getY(i) / 2.5);
      return skirt;
    })).concat(ribbon(OUTSIDE.spur, 4.6, 0.03), ribbon(OUTSIDE.road, OUTSIDE.width, 0.02))),
    path: merge([
      ...WAYS.filter((r) => r.kind === 'path').map((r) => ribbon(r.points, r.width, 0.015)),
      ...LAWNS.pads.map((p) => new THREE.CircleGeometry(PAD, 28).rotateX(-Math.PI / 2).translate(p.x, 0.02, p.z)),
    ]),
    lawn: flatPolygon(AREAS.find((a) => a.kind === 'garden')!.polygon, 0.04),
    areas: merge(AREAS.filter((a) => a.kind !== 'garden').map((a) => tint(flatPolygon(a.polygon, 0.04), { garden: '', basketball: '#b9695f', futsal: '#4a7a50', cricket: '#c6a785' }[a.kind]))),
    wall: merge([
      ...[[x0, OUTSIDE.gap[0] - OUTSIDE.half], [OUTSIDE.gap[0] + OUTSIDE.half, x1]].map(([a, b]) => tiledBox(b! - a!, 2, 0.3, (a! + b!) / 2, 1, z0, 2.6, 2.6)),
      ...[-1, 1].map((k) => tiledBox(0.6, 2.5, 0.6, OUTSIDE.gap[0] + k * OUTSIDE.half, 1.25, z0, 2.6, 2.6)), tiledBox(w, 2, 0.3, (x0 + x1) / 2, 1, z1, 2.6, 2.6),
      tiledBox(0.3, 2, d, x0, 1, (z0 + z1) / 2, 2.6, 2.6), tiledBox(0.3, 2, d, x1, 1, (z0 + z1) / 2, 2.6, 2.6),
    ]),
    field: new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, -0.06, (z0 + z1) / 2),
    plazaShape: flatPolygon(CAFETERIA.plaza, 0.05),
    turfPaver: tiles('#ada08c', '#5f8438', 1),
    walk: ribbon(GARDEN.walkway, 1.8, 0.055),
    map: groundMap(),
    render: levelled('plaster').multiply(new THREE.Color('#cbbda2')),
  }), [x0, x1, z0, z1, w, d]);
  const m = useMemo(() => ({
    field: groundMaterial('grass', g.map, high), road: groundMaterial('road', g.map, high), path: groundMaterial('paver', g.map, high),
    lawn: groundMaterial('grass', g.map, high, { tint: '#56832f', lush: 0.45 }), plaza: groundMaterial('paver', g.map, high, { tint: '#a9705f' }),
  }), [g, high]);
  useEffect(() => () => Object.values(m).forEach((q) => q.dispose()), [m]);
  return (
    <group>
      <mesh geometry={g.field} material={m.field} receiveShadow />
      <mesh geometry={g.path} material={m.path} receiveShadow />
      <mesh geometry={g.road} material={m.road} receiveShadow />
      <mesh geometry={g.lawn} material={m.lawn} receiveShadow />
      <mesh geometry={g.areas} receiveShadow><meshStandardMaterial vertexColors roughness={1} /></mesh>
      <mesh geometry={g.wall} receiveShadow><meshStandardMaterial map={scan('plaster')} color={g.render} roughness={0.95} /></mesh>
      <mesh geometry={g.plazaShape} material={m.plaza} receiveShadow />
      <mesh geometry={g.walk} receiveShadow><meshStandardMaterial {...g.turfPaver} bumpScale={BUMP} /></mesh>
      <Kerbs />
    </group>
  );
}
