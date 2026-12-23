import { AREAS, BOUNDS, BUILDINGS, CAFETERIA, GARDEN, ROADS, lineDistance } from '@iter/shared';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { box, contains, flatPolygon, merge, ribbon, tint } from './geo.ts';
import { BUMP, concrete } from './facades.ts';
import { random, relief, repeat, surface, type Surface } from './labels.ts';

/** Lawn, 8 m to a tile: short strokes of several greens lying every way. */
function turf() {
  return repeat(surface(512, 512, (c, r) => {
    const rnd = random(11), tones = ['#6f8f45', '#7d9c4f', '#62823b', '#8aa65a', '#93a864', '#7f8a50'];
    c.fillStyle = '#74924a';
    c.fillRect(0, 0, 512, 512);
    r.fillStyle = relief(0.35, 0.95);
    r.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 9000; i++) {
      const x = rnd() * 512, y = rnd() * 512, a = rnd() * 6.28, l = 3 + rnd() * 6;
      c.strokeStyle = tones[i % tones.length]!;
      r.strokeStyle = relief(0.35 + rnd() * 0.4, 0.8 + rnd() * 0.2);
      for (const q of [c, r]) { q.lineWidth = 1.2; q.beginPath(); q.moveTo(x, y); q.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); q.stroke(); }
    }
  }), 1 / 8, 1 / 8);
}

/** One road width by two: pale poured-concrete slabs with expansion joints, stains and dusty edges, as in the Cafeteria road photos. */
function slabs() {
  return repeat(surface(512, 1024, (c, r) => {
    const rnd = random(5);
    c.fillStyle = '#b8b2aa';
    c.fillRect(0, 0, 512, 1024);
    r.fillStyle = relief(0.55, 0.9);
    r.fillRect(0, 0, 512, 1024);
    for (let k = 0; k < 4; k++) { // each slab was poured on its own day
      c.fillStyle = ['rgba(255,250,240,0.07)', 'rgba(70,64,58,0.06)', 'rgba(70,64,58,0.02)', 'rgba(255,250,240,0.03)'][k]!;
      c.fillRect((k % 2) * 256, k < 2 ? 0 : 512, 256, 512);
    }
    for (let i = 0; i < 16000; i++) {
      const x = rnd() * 512, y = rnd() * 1024, s = 1 + rnd() * 1.6, k = rnd();
      c.fillStyle = k > 0.5 ? `rgba(226,221,212,${k * 0.32})` : `rgba(92,86,80,${0.26 - k * 0.3})`;
      c.fillRect(x, y, s, s);
      r.fillStyle = relief(0.45 + k * 0.2, 0.8 + k * 0.2);
      r.fillRect(x, y, s, s);
    }
    for (const x of [128, 384]) { // tyre paths, darkened by rubber
      const g = c.createLinearGradient(x - 60, 0, x + 60, 0);
      g.addColorStop(0, 'rgba(74,70,66,0)'); g.addColorStop(0.5, 'rgba(74,70,66,0.17)'); g.addColorStop(1, 'rgba(74,70,66,0)');
      c.fillStyle = g;
      c.fillRect(x - 60, 0, 120, 1024);
    }
    for (const x of [0, 512]) {
      const g = c.createLinearGradient(x, 0, Math.abs(x - 60), 0);
      g.addColorStop(0, 'rgba(158,132,98,0.45)'); g.addColorStop(1, 'rgba(158,132,98,0)');
      c.fillStyle = g;
      c.fillRect(x ? 452 : 0, 0, 60, 1024);
    }
    c.fillStyle = 'rgba(66,61,56,0.62)';
    r.fillStyle = relief(0.15, 1);
    for (const q of [c, r]) { q.fillRect(253, 0, 6, 1024); q.fillRect(0, 0, 512, 5); q.fillRect(0, 512, 512, 5); }
    c.strokeStyle = 'rgba(70,64,60,0.45)';
    r.strokeStyle = relief(0.25, 0.8);
    for (let i = 0; i < 4; i++) {
      let x = rnd() * 512, y = rnd() * 1024;
      for (const q of [c, r]) { q.lineWidth = 1.5; q.beginPath(); q.moveTo(x, y); }
      for (let k = 0; k < 7; k++) { x += (rnd() - 0.5) * 50; y += rnd() * 30; c.lineTo(x, y); r.lineTo(x, y); }
      c.stroke();
      r.stroke();
    }
  }), 1, 0.5);
}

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

/** Large soft patches from the same texture, so the lawn never shows its tiling. */
function patches(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    float patchy = texture2D( map, vMapUv * 0.037, 3.0 ).g + texture2D( map, vMapUv * 0.011 + 0.3, 3.0 ).g;
    diffuseColor.rgb *= mix( vec3( 0.72, 0.8, 0.66 ), vec3( 1.24, 1.14, 1.12 ), smoothstep( 0.44, 0.62, patchy ) );`);
}

function metres(g: THREE.PlaneGeometry) {
  const uv = g.getAttribute('uv'), p = g.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i), p.getY(i));
  return g;
}
/** Keeps the middle joint out of a road's rounded end. */
function plain(g: THREE.CircleGeometry) {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, 0.15 + uv.getX(i) * 0.3);
  return g;
}

const KERB = 0.7;
const PAVED = [CAFETERIA.plaza, ...AREAS.map((a) => a.polygon)];
/** Blue-and-white painted kerb stones, skipped wherever another road joins. */
function kerbs() {
  const stones: { x: number; z: number; yaw: number; blue: boolean }[] = [];
  for (const r of ROADS.filter((q) => q.kind === 'road')) for (const side of [-1, 1]) {
    let n = 0;
    for (let i = 1; i < r.points.length; i++) {
      const [ax, az] = r.points[i - 1]!, [bx, bz] = r.points[i]!;
      const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len;
      for (let d = KERB / 2; d < len; d += KERB, n++) {
        const off = side * (r.width / 2 + 0.12);
        const x = ax + dx * d - dz * off, z = az + dz * d + dx * off;
        if (ROADS.some((o) => o !== r && lineDistance(x, z, o.points) < o.width / 2 + 0.15) || lineDistance(x, z, r.points) < r.width / 2) continue;
        if (PAVED.some((p) => contains(p, x, z))) continue;
        stones.push({ x, z, yaw: -Math.atan2(dz, dx), blue: n % 2 === 0 });
      }
    }
  }
  return stones;
}

function Kerbs({ paint }: { paint: Surface }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const stones = useMemo(kerbs, []);
  useLayoutEffect(() => {
    const m = ref.current!, o = new THREE.Object3D(), blue = new THREE.Color('#1878d0'), white = new THREE.Color('#f0f2f4');
    stones.forEach((s, i) => {
      o.position.set(s.x, 0.09, s.z);
      o.rotation.y = s.yaw;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, s.blue ? blue : white);
    });
    m.computeBoundingSphere();
  }, [stones]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, stones.length]} receiveShadow>
      <boxGeometry args={[KERB, 0.2, 0.24]} />
      <meshStandardMaterial {...paint} roughness={0.6} bumpScale={BUMP} />
    </instancedMesh>
  );
}

export function Ground() {
  const evening = useStore((s) => s.evening);
  const [x0, z0, x1, z1] = BOUNDS, w = x1 - x0, d = z1 - z0;
  const g = useMemo(() => ({
    road: merge(ROADS.filter((r) => r.kind === 'road').flatMap((r) => [
      ribbon(r.points, r.width, 0.035),
      // Round ends fill the wedge where two roads meet at an angle.
      ...[r.points[0]!, r.points.at(-1)!].map(([x, z]) => plain(new THREE.CircleGeometry(r.width / 2, 16)).rotateX(-Math.PI / 2).translate(x, 0.03, z)),
    ])),
    path: merge(ROADS.filter((r) => r.kind === 'path').map((r) => ribbon(r.points, r.width, 0.015))),
    apron: merge(BUILDINGS.map((b) => {
      const cx = (b.bounds[0] + b.bounds[2]) / 2, cz = (b.bounds[1] + b.bounds[3]) / 2;
      // Paved skirt: push each corner 1.6 m away from the middle.
      return flatPolygon(b.polygon.map(([x, z]) => { const l = Math.hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / l) * 1.6, z + ((z - cz) / l) * 1.6] as const; }), -0.02);
    })),
    lawn: flatPolygon(AREAS.find((a) => a.kind === 'garden')!.polygon, 0.04),
    areas: merge(AREAS.filter((a) => a.kind !== 'garden').map((a) => tint(flatPolygon(a.polygon, 0.04), { garden: '', basketball: '#cd6461', futsal: '#2f8b46', cricket: '#c6a785' }[a.kind]))),
    wall: merge([
      box(w, 2, 0.3, (x0 + x1) / 2, 1, z0), box(w, 2, 0.3, (x0 + x1) / 2, 1, z1),
      box(0.3, 2, d, x0, 1, (z0 + z1) / 2), box(0.3, 2, d, x1, 1, (z0 + z1) / 2),
    ]),
    // Flat polygons carry their position as uv, so these repeat per metre; this plane matches them.
    field: metres(new THREE.PlaneGeometry(1600, 1600)),
    grass: turf(),
    slabs: slabs(),
    paver: tiles('#c9b496', '#a08c6e', 1),
    skirt: repeat(concrete('#c2b9a8'), 0.25, 0.25),
    render: concrete('#d8ccb4'),
    kerb: concrete(),
    plaza: tiles('#b86f68', '#9d9994', 0.4),
    plazaShape: flatPolygon(CAFETERIA.plaza, 0.05),
    turfPaver: tiles('#b4a48d', '#5f8c39', 1),
    walk: ribbon(GARDEN.walkway, 1.8, 0.055),
  }), [x0, x1, z0, z1, w, d]);
  return (
    <group>
      <mesh geometry={g.field} rotation-x={-Math.PI / 2} position={[(x0 + x1) / 2, -0.06, (z0 + z1) / 2]} receiveShadow>
        <meshStandardMaterial {...g.grass} bumpScale={BUMP} onBeforeCompile={patches} />
      </mesh>
      <mesh geometry={g.apron} receiveShadow><meshStandardMaterial {...g.skirt} bumpScale={BUMP} /></mesh>
      <mesh geometry={g.path} receiveShadow><meshStandardMaterial {...g.paver} bumpScale={BUMP} /></mesh>
      <mesh geometry={g.road} receiveShadow><meshStandardMaterial {...g.slabs} bumpScale={BUMP} roughness={evening ? 0.8 : 1} /></mesh>
      <mesh geometry={g.lawn} receiveShadow><meshStandardMaterial {...g.grass} color="#c4e39a" bumpScale={BUMP} onBeforeCompile={patches} /></mesh>
      <mesh geometry={g.areas} receiveShadow><meshStandardMaterial vertexColors roughness={1} /></mesh>
      <mesh geometry={g.wall} receiveShadow><meshStandardMaterial {...g.render} bumpScale={BUMP} /></mesh>
      <mesh geometry={g.plazaShape} receiveShadow><meshStandardMaterial {...g.plaza} bumpScale={BUMP} /></mesh>
      <mesh geometry={g.walk} receiveShadow><meshStandardMaterial {...g.turfPaver} bumpScale={BUMP} /></mesh>
      <Kerbs paint={g.kerb} />
    </group>
  );
}
