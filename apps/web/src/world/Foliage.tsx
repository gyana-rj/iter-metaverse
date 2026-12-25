import { PROPS, type Prop } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { merge, tint } from './geo.ts';
import { Loaded } from './HeroGate.tsx';
import { Instances } from './Instances.tsx';
import { canvasTexture, random } from './labels.ts';
import { BEDS, BOUGAINVILLEA, SHRUBS } from './lawns.ts';
import { TREE_LINE } from './treeLine.ts';

/** Built by assets/blender/plants.py. */
const URL = `${import.meta.env.BASE_URL}models/plants.glb`;

const time = { value: 0 };
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** Bends each plant in the breeze, more towards its top, and lights leaves by the shape of the crown instead of by each flat card. */
export function breeze(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.time = time;
  shader.vertexShader = `uniform float time;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    vec2 root = instanceMatrix[3].xz;
    float bend = transformed.y * transformed.y * 0.0045;
    float gust = 0.6 + 0.4 * sin( time * 0.45 + root.x * 0.04 );
    transformed.x += ( sin( time * 1.3 + root.x * 0.35 + root.y * 0.2 ) * bend + sin( time * 3.7 + position.x * 4.0 + position.y * 2.5 ) * 0.02 * min( transformed.y, 1.0 ) ) * gust;
    transformed.z += ( cos( time * 1.1 + root.y * 0.3 ) * bend + cos( time * 3.1 + position.z * 4.0 + position.y * 2.0 ) * 0.02 * min( transformed.y, 1.0 ) ) * gust;`)}`;
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize( vNormal );\nnonPerturbedNormal = normal;');
}

/** A spray of leaves on clear ground. The strip below it is solid white, for bark and the inner crown, and wide enough to survive mipmapping. */
function leaves() {
  return canvasTexture(256, 320, (c) => {
    const rnd = random(23);
    for (let i = 0; i < 190; i++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 104, l = 13 + rnd() * 13;
      const shade = Math.round(150 + rnd() * 105);
      c.save();
      c.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
      c.rotate(a + (rnd() - 0.5) * 1.8);
      c.fillStyle = `rgb(${shade - 8},${shade},${shade - 22})`;
      c.beginPath();
      c.ellipse(0, 0, l, l * 0.4, 0, 0, 7);
      c.fill();
      c.restore();
    }
    c.fillStyle = '#fff';
    c.fillRect(0, 262, 256, 58);
  });
}
/** Points a whole geometry at the solid strip of the leaf texture. */
function solid(g: THREE.BufferGeometry) {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.07);
  return g;
}

/** Trunk, forked branches, and layered crowns: a dark core wrapped in leaf cards that get lighter towards the top. */
function tree() {
  const rnd = random(41), parts: THREE.BufferGeometry[] = [];
  const limb = (r0: number, r1: number, from: THREE.Vector3, to: THREE.Vector3) => {
    const d = to.clone().sub(from), g = new THREE.CylinderGeometry(r1, r0, d.length(), 6).translate(0, d.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(from.x, from.y, from.z);
    parts.push(tint(solid(g), '#6f5741'));
  };
  const fork = new THREE.Vector3(0.08, 1.9, 0);
  limb(0.24, 0.15, new THREE.Vector3(), fork);
  const crowns = [[0, 4.15, 0, 1.35], [1.15, 3.35, 0.45, 1.1], [-1.05, 3.45, -0.55, 1.15], [0.15, 3.2, -1.2, 0.95], [-0.35, 3.15, 1.15, 1]] as const;
  for (const [x, y, z, r] of crowns) {
    const mid = new THREE.Vector3(x, y, z);
    limb(0.1, 0.04, fork, mid);
    parts.push(tint(solid(new THREE.IcosahedronGeometry(r * 0.72, 1).scale(1, 0.8, 1).translate(x, y, z)), '#2f4724'));
    for (let i = 0; i < 15; i++) {
      const up = 1 - (2 * (i + 0.5)) / 15, a = i * 2.39996 + x, flat = Math.sqrt(1 - up * up);
      const out = new THREE.Vector3(Math.cos(a) * flat, up * 0.8, Math.sin(a) * flat), size = r * (1.05 + rnd() * 0.35);
      const g = new THREE.PlaneGeometry(size, size).rotateZ(rnd() * 6.28);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() * 0.6, rnd() - 0.5)).normalize()));
      g.translate(x + out.x * r * 0.78, y + out.y * r * 0.78, z + out.z * r * 0.78);
      const n = g.getAttribute('normal'), p = g.getAttribute('position'), uv = g.getAttribute('uv'), v = new THREE.Vector3();
      for (let k = 0; k < n.count; k++) {
        v.fromBufferAttribute(p, k).sub(mid).normalize().add(new THREE.Vector3(0, 0.35, 0)).normalize();
        n.setXYZ(k, v.x, v.y, v.z);
        uv.setY(k, 0.2 + uv.getY(k) * 0.8);
      }
      const high = (y + out.y * r - 2.4) / 3;
      parts.push(tint(g, `#${new THREE.Color('#47682c').lerp(new THREE.Color('#7fa048'), THREE.MathUtils.clamp(high, 0, 1) * 0.8 + rnd() * 0.2).getHexString()}`));
    }
  }
  return merge(parts);
}

/** One drooping palm leaf: a folded strip that narrows to its tip. */
function frond(yaw: number, tier: number) {
  const g = new THREE.PlaneGeometry(0.62, 2.3, 2, 5).toNonIndexed(), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / 2.3 + 0.5, side = p.getX(i) * Math.sin(Math.PI * (0.15 + t * 0.85));
    p.setXYZ(i, side, 4.9 + (0.8 - tier * 0.25) * Math.sin(t * Math.PI * 0.75) - t * t * (0.8 + tier * 0.35) - Math.abs(side) * 0.5, t * 2.2);
  }
  g.computeVertexNormals();
  const n = g.getAttribute('normal');
  for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return tint(g.rotateY(yaw), ['#4b7a30', '#5b8c3a', '#3f6a2b'][tier]!);
}

/** Shown until the model has loaded, or if it cannot. */
function PlainFoliage() {
  const g = useMemo(() => ({
    tree: tree(), leaves: leaves(),
    palm: merge([
      tint(new THREE.CylinderGeometry(0.1, 0.17, 4.4, 9).translate(0, 2.2, 0), '#8d8371'),
      ...Array.from({ length: 14 }, (_, i) => frond((i / 14) * Math.PI * 2 + (i % 2) * 0.2, i % 3)),
    ]),
  }), []);
  return (
    <>
      <Instances items={PROPS.trees} geometry={g.tree}><meshStandardMaterial map={g.leaves} alphaTest={0.45} vertexColors roughness={0.85} side={THREE.DoubleSide} onBeforeCompile={breeze} /></Instances>
      <Instances items={PROPS.palms} geometry={g.palm}><meshStandardMaterial vertexColors roughness={0.6} side={THREE.DoubleSide} onBeforeCompile={breeze} /></Instances>
    </>
  );
}

type Spot = readonly [...Prop, y?: number];
/** Every plant of one kind, and how much of the near range it uses: small plants can turn simple sooner. */
const KINDS: Record<string, { spots: readonly Spot[]; range: number }> = (() => {
  const rnd = random(29), trees: Record<string, Spot[]> = { tree_rain: [], tree_mango: [], tree_gulmohar: [] };
  for (const t of [...PROPS.trees, ...TREE_LINE]) { const r = rnd(); trees[r < 0.4 ? 'tree_rain' : r < 0.82 ? 'tree_mango' : 'tree_gulmohar']!.push(t); }
  return {
    ...Object.fromEntries(Object.entries(trees).map(([k, spots]) => [k, { spots, range: 1 }])),
    palm: { spots: PROPS.palms, range: 1 }, shrub: { spots: SHRUBS, range: 0.6 }, bougainvillea: { spots: BOUGAINVILLEA, range: 0.6 }, flower_bed: { spots: BEDS, range: 0.6 },
  };
})();
const NEAR = { high: 32, balanced: 18, low: 9 }; // metres
const LOOK_EVERY = 0.3; // seconds

/** Two draw calls for all plants of a kind: the full model close by, the simple one further off. Shadows always use the simple one. */
function plants(near: THREE.BufferGeometry, far: THREE.BufferGeometry, material: THREE.Material, spots: readonly Spot[], range: number) {
  const o = new THREE.Object3D(), full = new THREE.InstancedMesh(near, material, spots.length), simple = new THREE.InstancedMesh(far, material, spots.length);
  const matrices = spots.map(([x, z, yaw, scale, y = 0]) => { o.position.set(x, y, z); o.rotation.y = yaw; o.scale.setScalar(scale); o.updateMatrix(); return o.matrix.clone(); });
  const close = spots.map(() => false);
  let fresh = true;
  for (const m of [full, simple]) { m.receiveShadow = true; m.frustumCulled = false; }
  full.count = 0;
  simple.castShadow = true;
  // The close ones come last in the simple list: only the shadow pass draws that far.
  simple.onBeforeShadow = () => { simple.count = spots.length; };
  simple.onAfterShadow = () => { simple.count = spots.length - full.count; };
  const update = (x: number, z: number, reach: number) => {
    let changed = fresh;
    spots.forEach(([px, pz], i) => {
      const now = Math.hypot(px - x, pz - z) < reach * range + (close[i] ? 2 : 0); // the gap stops flicker at the edge
      if (now !== close[i]) { close[i] = now; changed = true; }
    });
    if (!changed) return;
    fresh = false;
    let n = 0, last = spots.length;
    matrices.forEach((m, i) => { if (close[i]) { full.setMatrixAt(spots.length - last, m); simple.setMatrixAt(--last, m); } else simple.setMatrixAt(n++, m); });
    full.count = spots.length - last;
    simple.count = n;
    full.visible = full.count > 0;
    full.instanceMatrix.needsUpdate = simple.instanceMatrix.needsUpdate = true;
  };
  return { meshes: [full, simple], update };
}

function ModelFoliage() {
  const { nodes } = useGLTF(URL, false, false); // no Draco or Meshopt: drei would fetch the decoder from a CDN
  const quality = useStore((s) => s.quality), next = useRef(0);
  const kit = useMemo(() => {
    const map = leaves(), model = (name: string) => (nodes[name] as THREE.Mesh).geometry;
    map.flipY = false; // as glTF counts
    const material = new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    material.onBeforeCompile = breeze;
    return { map, material, kinds: Object.entries(KINDS).map(([name, { spots, range }]) => plants(model(name), model(`${name}_far`), material, spots, range)) };
  }, [nodes]);
  useEffect(() => () => { kit.map.dispose(); kit.material.dispose(); for (const k of kit.kinds) for (const m of k.meshes) m.dispose(); }, [kit]);
  useFrame(({ clock, camera }) => {
    if (clock.elapsedTime < next.current) return;
    next.current = clock.elapsedTime + LOOK_EVERY;
    for (const k of kit.kinds) k.update(camera.position.x, camera.position.z, NEAR[quality]);
  });
  return kit.kinds.flatMap((k) => k.meshes).map((m, i) => <primitive key={i} object={m} />);
}

// shortcut: shadows use three's own depth material, so they do not sway; the drift is a few centimetres. Give the meshes a customDepthMaterial if the wind gets stronger.
export function Foliage() {
  useFrame((_, dt) => { if (!still.matches) time.value += Math.min(dt, 0.1); });
  return <Loaded plain={<PlainFoliage />}><ModelFoliage /></Loaded>;
}
