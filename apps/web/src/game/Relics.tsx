import type { Relic } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { box, merge, tint } from '../world/geo.ts';

/** Indexed like RELIC_KINDS. */
const shapes = () => [
  merge([
    tint(new THREE.CylinderGeometry(0.34, 0.24, 0.6, 14), '#c96f3b'), tint(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 14).translate(0, 0.29, 0), '#8a4a20'),
    tint(new THREE.TorusGeometry(0.17, 0.05, 6, 12).translate(0.36, 0, 0), '#c96f3b'),
  ]),
  merge([tint(box(0.72, 0.92, 0.16), '#2f6db5'), tint(box(0.66, 0.86, 0.12, 0.05), '#fffaf0'), tint(box(0.44, 0.2, 0.18, 0, 0.2), '#f2b134')]),
  merge([tint(box(0.6, 0.84, 0.05), '#fffaf0'), tint(box(0.6, 0.2, 0.06, 0, 0.32), '#b4492f'), tint(box(0.26, 0.28, 0.07, 0, 0.02), '#8d5b3e'), tint(box(0.05, 0.6, 0.03, 0, 0.7), '#14213a')]),
  merge([tint(box(0.76, 1, 0.04), '#fffaf0'), ...[0.3, 0.15, 0, -0.15, -0.3].map((y, i) => tint(box(0.6, 0.05, 0.06, 0, y), i % 2 ? '#d1495b' : '#3a7d44'))]),
  merge([tint(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 20).rotateX(Math.PI / 2), '#f2b134'), tint(new THREE.TorusGeometry(0.33, 0.04, 6, 20).translate(0, 0, 0.05), '#a8741a'), tint(box(0.1, 0.34, 0.16), '#a8741a')]),
];

/** Glows in its own colours, so a relic still reads as a cup or a book. */
function glowByColour(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.12 + 0.88 * vColor.rgb;');
}

function RelicItem({ relic, geometry }: { relic: Relic; geometry: THREE.BufferGeometry }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    ref.current!.rotation.y = clock.elapsedTime * 2 + relic.id;
    ref.current!.position.y = 1.35 + Math.sin(clock.elapsedTime * 2.4 + relic.id) * 0.18;
  });
  return (
    <group position={[relic.x, 0, relic.z]}>
      <mesh ref={ref} geometry={geometry} scale={1.35}><meshStandardMaterial vertexColors emissive="#ffb833" emissiveIntensity={3.6} roughness={0.5} onBeforeCompile={glowByColour} /></mesh>
      <mesh position-y={6}>
        <cylinderGeometry args={[0.35, 0.7, 12, 12, 1, true]} />
        <meshBasicMaterial color="#ffc64d" transparent opacity={0.2} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}

export function Relics() {
  const relics = useStore((s) => s.rush.relics);
  const geos = useMemo(shapes, []);
  return relics.map((r) => <RelicItem key={r.id} relic={r} geometry={geos[r.kind]!} />);
}
