import { AREAS, GARDEN, PROPS, type Prop, lineDistance } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { contains, merge, tint } from './geo.ts';
import { Instances } from './Instances.tsx';
import { canvasTexture, random } from './labels.ts';

const time = { value: 0 };
const still = matchMedia('(prefers-reduced-motion: reduce)');

/** Bends each plant in the breeze, more towards its top, and lights leaves by the shape of the crown instead of by each flat card. */
function breeze(shader: THREE.WebGLProgramParametersWithUniforms) {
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
    parts.push(tint(solid(new THREE.IcosahedronGeometry(r * 0.72, 1).scale(1, 0.8, 1).translate(x, y, z)), '#2f4a22'));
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
      parts.push(tint(g, `#${new THREE.Color('#4d7030').lerp(new THREE.Color('#93b356'), THREE.MathUtils.clamp(high, 0, 1) * 0.8 + rnd() * 0.2).getHexString()}`));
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
  return tint(g.rotateY(yaw), ['#5a8a34', '#6a9a3c', '#4c7a2c'][tier]!);
}

/** Seven blades, dark at the root. */
function tuft() {
  const pos: number[] = [], nor: number[] = [], color: number[] = [], rnd = random(9);
  const root = new THREE.Color('#4c6a2a'), tip = new THREE.Color('#9dbb58');
  for (let i = 0; i < 7; i++) {
    const a = rnd() * 6.28, x = (rnd() - 0.5) * 0.3, z = (rnd() - 0.5) * 0.3, h = 0.14 + rnd() * 0.16, w = 0.018, lean = 0.05 + rnd() * 0.08;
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

/** Scatters tufts over OYO Garden's lawn, clear of the walkway and stonework. */
function lawn(count: number) {
  const { polygon, bounds: [x0, z0, x1, z1] } = AREAS.find((a) => a.kind === 'garden')!, rnd = random(77), out: Prop[] = [];
  const stone = [...GARDEN.terraces, ...GARDEN.platforms, GARDEN.statue, GARDEN.pylon];
  for (let tries = 0; out.length < count && tries < count * 8; tries++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    if (!contains(polygon, x, z) || lineDistance(x, z, GARDEN.walkway) < 1.05) continue;
    if (stone.some((s) => Math.abs(x - s.x) < s.w / 2 + 0.15 && Math.abs(z - s.z) < s.d / 2 + 0.15)) continue;
    out.push([x, z, rnd() * 6.28, 0.7 + rnd() * 0.8]);
  }
  return out;
}

// shortcut: shadows use three's own depth material, so they do not sway; the drift is a few centimetres. Give the meshes a customDepthMaterial if the wind gets stronger.
export function Foliage() {
  const high = useStore((s) => s.quality === 'high');
  const g = useMemo(() => ({
    tree: tree(), tuft: tuft(), leaves: leaves(),
    palm: merge([
      tint(new THREE.CylinderGeometry(0.1, 0.17, 4.4, 9).translate(0, 2.2, 0), '#8d8371'),
      ...Array.from({ length: 9 }, (_, i) => tint(new THREE.CylinderGeometry(0.15 - i * 0.004, 0.13 - i * 0.004, 0.07, 9).translate(0, 0.5 + i * 0.45, 0), '#756b5b')), // leaf scars
      tint(new THREE.CylinderGeometry(0.11, 0.12, 0.9, 7).translate(0, 4.5, 0), '#6f9a4a'),
      ...Array.from({ length: 14 }, (_, i) => frond((i / 14) * Math.PI * 2 + (i % 2) * 0.2, i % 3)),
    ]),
  }), []);
  const tufts = useMemo(() => lawn(high ? 7000 : 1800), [high]);
  useFrame((_, dt) => { if (!still.matches) time.value += Math.min(dt, 0.1); });
  return (
    <>
      <Instances items={PROPS.trees} geometry={g.tree}><meshStandardMaterial map={g.leaves} alphaTest={0.45} vertexColors roughness={0.85} side={THREE.DoubleSide} onBeforeCompile={breeze} /></Instances>
      <Instances items={PROPS.palms} geometry={g.palm}><meshStandardMaterial vertexColors roughness={0.6} side={THREE.DoubleSide} onBeforeCompile={breeze} /></Instances>
      <Instances key={tufts.length} items={tufts} geometry={g.tuft} shadow={false} y={0.04}><meshStandardMaterial vertexColors roughness={0.9} side={THREE.DoubleSide} onBeforeCompile={breeze} /></Instances>
    </>
  );
}
