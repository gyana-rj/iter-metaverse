import { AREAS, PROPS } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { me } from '../net.ts';
import { useStore } from '../store.ts';
import { breeze } from './Foliage.tsx';
import { contains, merge, tint } from './geo.ts';
import { openGround } from './groundMap.ts';
import { random } from './labels.ts';

const MOVE = 3; // walk this far before the patch around you is laid out again
const { polygon: GARDEN_LAWN } = AREAS.find((a) => a.kind === 'garden')!;

/** Seven blades, dark at the root. The watered garden grows them taller and wider. */
function tuft(garden: boolean) {
  const pos: number[] = [], nor: number[] = [], color: number[] = [], rnd = random(9), grow = garden ? 1.9 : 1;
  const root = new THREE.Color(garden ? '#3c6a20' : '#466029'), tip = new THREE.Color(garden ? '#8fc04a' : '#8fab58');
  for (let i = 0; i < 7 * grow; i++) {
    const a = rnd() * 6.28, x = (rnd() - 0.5) * 0.24 * grow, z = (rnd() - 0.5) * 0.24 * grow, h = (0.08 + rnd() * 0.13) * (garden ? 1.4 : 1), w = 0.011 * (garden ? 1.5 : 1), lean = 0.04 + rnd() * 0.07;
    pos.push(x - Math.cos(a) * w, 0, z - Math.sin(a) * w, x + Math.cos(a) * w, 0, z + Math.sin(a) * w, x - Math.sin(a) * lean, h, z + Math.cos(a) * lean);
    nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    color.push(...root.toArray(), ...root.toArray(), ...tip.toArray());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return g;
}
/** A few dry leaves, each a creased diamond. */
function litter() {
  const rnd = random(57), tones = ['#8f6a3c', '#a98a4a', '#7a5236', '#b09a58'];
  return merge(tones.map((color) => {
    const g = new THREE.PlaneGeometry(0.075, 0.13, 2, 2), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const along = p.getY(i) / 0.065;
      p.setXYZ(i, p.getX(i) * (1 - Math.abs(along) * 0.9), p.getY(i), Math.abs(p.getX(i)) * 0.5 + along * along * 0.012);
    }
    g.rotateX(-Math.PI / 2 + (rnd() - 0.5) * 0.4).rotateY(rnd() * 6.28).translate((rnd() - 0.5) * 0.9, 0.012, (rnd() - 0.5) * 0.9);
    g.computeVertexNormals();
    return tint(g, color);
  }));
}

/** Same three numbers for the same spot every time, so nothing moves when you come back. */
function hash(i: number, j: number) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return [(h & 1023) / 1023, ((h >>> 10) & 1023) / 1023, ((h >>> 20) & 1023) / 1023] as const;
}

type Open = ReturnType<typeof openGround>;
/** Fills the instances around you. `want` gives the chance that something grows at a spot. */
function Patch({ geometry, reach, cell, max, want, size, y, wind }: { geometry: THREE.BufferGeometry; reach: number; cell: number; max: number; want: (x: number, z: number) => number; size: number; y: number; wind: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null), at = useRef({ x: Infinity, z: Infinity }), o = useMemo(() => new THREE.Object3D(), []);
  const centre = useMemo(() => ({ value: new THREE.Vector2() }), []);
  useFrame(() => {
    centre.value.set(me.x, me.z);
    if (Math.hypot(me.x - at.current.x, me.z - at.current.z) < MOVE) return;
    at.current = { x: me.x, z: me.z };
    const m = ref.current!, ci = Math.round(me.x / cell), cj = Math.round(me.z / cell), n = Math.ceil((reach + MOVE) / cell);
    let count = 0;
    for (let i = ci - n; i <= ci + n && count < max; i++) for (let j = cj - n; j <= cj + n && count < max; j++) {
      const [a, b, c] = hash(i, j), x = (i + a - 0.5) * cell, z = (j + b - 0.5) * cell;
      if (Math.hypot(x - me.x, z - me.z) > reach + MOVE || c >= want(x, z)) continue;
      o.position.set(x, y, z);
      o.rotation.y = a * 40;
      o.scale.setScalar(size * (0.7 + b * 0.7));
      o.updateMatrix();
      m.setMatrixAt(count++, o.matrix);
    }
    m.count = count;
    m.instanceMatrix.needsUpdate = true;
  });
  // Plants shrink away towards the rim, so new ones never pop up.
  const shader = (s: THREE.WebGLProgramParametersWithUniforms) => {
    if (wind) breeze(s);
    s.uniforms.centre = centre;
    s.vertexShader = `uniform vec2 centre;\n${s.vertexShader.replace('#include <project_vertex>', `transformed *= 1.0 - smoothstep( ${(reach * 0.6).toFixed(1)}, ${reach.toFixed(1)}, distance( instanceMatrix[3].xz, centre ) );\n#include <project_vertex>`)}`;
  };
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, max]} frustumCulled={false} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.95} side={THREE.DoubleSide} onBeforeCompile={shader} customProgramCacheKey={() => `patch-${reach}-${wind}`} />
    </instancedMesh>
  );
}

/** Grass and fallen leaves on open ground, near the player only. */
export function Scatter() {
  const high = useStore((s) => s.quality === 'high');
  const g = useMemo(() => ({ tuft: tuft(false), lush: tuft(true), litter: litter(), open: openGround() }), []);
  const [grass, garden, leaves] = useMemo(() => {
    const open: Open = g.open, trees = PROPS.trees;
    return [
      (x: number, z: number) => { const o = open(x, z); return !o.grass || contains(GARDEN_LAWN, x, z) ? 0 : o.edge ? 0.25 : 0.5; },
      (x: number, z: number) => (contains(GARDEN_LAWN, x, z) && open(x, z).grass ? 1 : 0),
      (x: number, z: number) => { const o = open(x, z), near = trees.some((t) => (t[0] - x) ** 2 + (t[1] - z) ** 2 < 14); return !o.grass && !o.edge ? 0 : near ? 0.75 : o.edge ? 0.12 : 0.03; },
    ];
  }, [g]);
  const reach = high ? 24 : 15;
  return (
    <group key={reach}>
      <Patch geometry={g.tuft} reach={reach} cell={high ? 0.5 : 0.6} max={high ? 6500 : 1900} want={grass} size={1} y={0} wind />
      <Patch geometry={g.lush} reach={reach} cell={high ? 0.42 : 0.5} max={high ? 8000 : 2600} want={garden} size={1} y={0.04} wind />
      <Patch geometry={g.litter} reach={reach} cell={1.1} max={high ? 900 : 400} want={leaves} size={1} y={0.045} wind={false} />
    </group>
  );
}
