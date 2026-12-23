import { PROPS } from '@iter/shared';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { LAMP_GLOW } from './facades.ts';
import { box, merge, tint } from './geo.ts';
import { Instances } from './Instances.tsx';
import { canvasTexture, makeLabel } from './labels.ts';

// The first seven stand in the green EV bay; the rest are students' own.
const PAINT = [...Array<string>(7).fill('#ffffff'), ...Array.from({ length: PROPS.scooters.length - 7 }, (_, i) => ['#c23a34', '#4a5058', '#3f6fb8', '#f2f2f2', '#d9a531', '#6e7a80', '#2f7f77'][(i * 3) % 7]!)];

/** Yellow and blue college bus, 8 m long, facing +x. */
function bus() {
  const YELLOW = '#e0b52c', BLUE = '#1b4c9e', GLASS = '#26323d', parts: THREE.BufferGeometry[] = [];
  const add = (color: string, w: number, h: number, d: number, x: number, y: number, z = 0) => parts.push(tint(box(w, h, d, x, y, z), color));
  add(YELLOW, 8, 1.15, 2.2, 0, 1);
  add(YELLOW, 7.9, 1.1, 2.1, 0, 2.1);
  add('#f1efe6', 7.7, 0.16, 1.95, 0, 2.72);
  add(BLUE, 8.02, 0.22, 2.23, 0, 1.36);
  add('#2b2f34', 7.8, 0.2, 2.1, 0, 0.42);
  for (const z of [-1.06, 1.06]) for (let i = 0; i < 7; i++) add(GLASS, 0.86, 0.72, 0.03, -3.3 + i * 0.98, 2.08, z);
  add('#33404b', 0.8, 1.75, 0.03, 3.45, 1.55, -1.115); // passenger door, on the kerb side
  add(GLASS, 0.03, 0.95, 1.9, 3.96, 2.05);
  add(GLASS, 0.03, 0.6, 1.7, -3.96, 2.15);
  add(BLUE, 0.05, 0.24, 1.7, 3.97, 2.62);
  add('#c9ced2', 0.1, 0.16, 2.2, 4.02, 0.55);
  for (const z of [-0.8, 0.8]) {
    add('#fff6dc', 0.05, 0.2, 0.32, 4.01, 0.86, z);
    add('#b3261e', 0.05, 0.26, 0.2, -4.01, 0.95, z);
    add('#23272c', 0.1, 0.34, 0.16, 4.1, 2, z * 1.55);
  }
  for (const x of [-2.4, 2.6]) for (const z of [-0.98, 0.98]) {
    parts.push(tint(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 16).rotateX(Math.PI / 2).translate(x, 0.46, z), '#17191c'));
    parts.push(tint(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 10).rotateX(Math.PI / 2).translate(x, 0.46, z), '#b9bec3'));
  }
  return merge(parts);
}

export function Props() {
  const evening = useStore((s) => s.evening);
  const g = useMemo(() => ({
    // Concrete foot, tapered mast, curved arm and a cast housing; the bulb is separate so only it glows.
    pole: merge([
      new THREE.CylinderGeometry(0.2, 0.24, 0.24, 8).translate(0, 0.12, 0), new THREE.CylinderGeometry(0.12, 0.12, 0.7, 8).translate(0, 0.55, 0),
      new THREE.CylinderGeometry(0.05, 0.085, 4.5, 8).translate(0, 2.9, 0),
      new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 5.1, 0), new THREE.Vector3(0, 5.42, 0.15), new THREE.Vector3(0, 5.34, 0.95)), 8, 0.035, 6),
      new THREE.SphereGeometry(0.2, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.85, 0.6, 2).translate(0, 5.28, 1.1),
    ]),
    head: new THREE.SphereGeometry(0.15, 10, 6).scale(0.85, 0.4, 2).translate(0, 5.27, 1.1),
    bus: bus(),
    busSign: merge([1, -1].map((k) => new THREE.PlaneGeometry(5, 0.42).rotateY(k > 0 ? 0 : Math.PI).translate(-0.4, 1.05, k * 1.112))),
    busText: makeLabel("SIKSHA 'O' ANUSANDHAN", { bg: 'rgba(0,0,0,0)', fg: '#1b4c9e', size: 48 }),
    pool: new THREE.CircleGeometry(5, 24).rotateX(-Math.PI / 2).translate(0, 0, 1.1),
    bench: merge([
      tint(box(1.8, 0.1, 0.5, 0, 0.48, 0), '#8a5a35'), tint(box(1.8, 0.45, 0.08, 0, 0.85, -0.24), '#8a5a35'),
      tint(box(0.1, 0.48, 0.45, -0.7, 0.24, 0), '#4b4b4b'), tint(box(0.1, 0.48, 0.45, 0.7, 0.24, 0), '#4b4b4b'),
    ]),
    bollard: merge([tint(new THREE.CylinderGeometry(0.12, 0.14, 0.8, 8).translate(0, 0.4, 0), '#f5f3ee'), tint(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8).translate(0, 0.7, 0), '#1878d0')]),
    ringPole: new THREE.CylinderGeometry(0.05, 0.09, 4.2, 6).translate(0, 2.1, 0),
    ring: new THREE.TorusGeometry(0.42, 0.05, 6, 20).rotateX(Math.PI / 2).translate(0, 4.25, 0),
    ringPool: new THREE.CircleGeometry(4, 24).rotateX(-Math.PI / 2),
    scooter: merge([
      ...[-0.55, 0.55].map((z) => tint(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12).rotateZ(Math.PI / 2).translate(0, 0.22, z), '#1d2024')),
      tint(box(0.3, 0.12, 0.8, 0, 0.34, 0.05), '#e9eceb'), tint(box(0.32, 0.42, 0.6, 0, 0.58, -0.4), '#f2f4f3'), tint(box(0.33, 0.12, 0.6, 0, 0.6, -0.4), '#3a943c'),
      tint(box(0.28, 0.1, 0.72, 0, 0.84, -0.36), '#23262b'), tint(box(0.34, 0.75, 0.12).rotateX(-0.2).translate(0, 0.72, 0.42), '#f2f4f3'), tint(box(0.66, 0.06, 0.06, 0, 1.08, 0.36), '#23262b'),
    ]),
    glow: canvasTexture(128, 128, (c) => {
      const r = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,190,105,0.5)');
      r.addColorStop(0.5, 'rgba(255,170,80,0.16)');
      r.addColorStop(1, 'rgba(255,160,70,0)');
      c.fillStyle = r;
      c.fillRect(0, 0, 128, 128);
    }),
  }), []);
  return (
    <group>
      <Instances items={PROPS.lamps} geometry={g.pole} shadow={false}><meshStandardMaterial color="#9aa2a8" roughness={0.45} metalness={0.6} /></Instances>
      <Instances items={PROPS.lamps} geometry={g.head} shadow={false}><meshStandardMaterial color="#f3ead6" emissive="#ffb866" emissiveIntensity={evening ? LAMP_GLOW : 0} /></Instances>
      <Instances items={PROPS.benches} geometry={g.bench}><meshStandardMaterial vertexColors roughness={0.9} /></Instances>
      <Instances items={PROPS.scooters} geometry={g.scooter} colors={PAINT}><meshStandardMaterial vertexColors roughness={0.35} /></Instances>
      <Instances items={PROPS.buses} geometry={g.bus}><meshStandardMaterial vertexColors roughness={0.3} /></Instances>
      <Instances items={PROPS.buses} geometry={g.busSign} shadow={false}><meshStandardMaterial map={g.busText.texture} transparent roughness={0.5} depthWrite={false} /></Instances>
      <Instances items={PROPS.rings} geometry={g.ringPole} shadow={false}><meshStandardMaterial color="#3a4149" roughness={0.6} /></Instances>
      <Instances items={PROPS.rings} geometry={g.ring} shadow={false}><meshStandardMaterial color="#f3ead6" emissive="#ffc67a" emissiveIntensity={evening ? LAMP_GLOW : 0} /></Instances>
      <Instances items={PROPS.bollards} geometry={g.bollard} shadow={false}><meshStandardMaterial vertexColors roughness={0.8} /></Instances>
      <group visible={evening}>
        <Instances items={PROPS.lamps} geometry={g.pool} shadow={false} y={0.08}>
          <meshBasicMaterial map={g.glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </Instances>
        <Instances items={PROPS.rings} geometry={g.ringPool} shadow={false} y={0.08}>
          <meshBasicMaterial map={g.glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </Instances>
      </group>
    </group>
  );
}
