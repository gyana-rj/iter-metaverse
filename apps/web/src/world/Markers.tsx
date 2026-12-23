import { ZONES } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type * as THREE from 'three';
import { makeLabel } from './labels.ts';
import { me } from '../net.ts';

/** Floating zone names, hidden when far away or right on top of you. */
export function Markers() {
  const group = useRef<THREE.Group>(null);
  const labels = useMemo(() => ZONES.map((z) => makeLabel(z.label, { size: 44, border: 'rgba(242,177,52,0.9)' })), []);
  useFrame(({ clock, camera }) => {
    group.current!.children.forEach((s, i) => {
      const z = ZONES[i]!, d = Math.hypot(z.x - me.x, z.z - me.z);
      s.visible = d > 9 && d < 130 && camera.position.distanceTo(s.position) > 14;
      s.position.y = z.markerHeight + Math.sin(clock.elapsedTime * 1.3 + i) * 0.25;
    });
  });
  return (
    <group ref={group}>
      {ZONES.map((z, i) => (
        <sprite key={z.id} position={[z.x, z.markerHeight, z.z]} scale={[1.7 * labels[i]!.aspect, 1.7, 1]}>
          <spriteMaterial map={labels[i]!.texture} fog={false} toneMapped={false} depthWrite={false} />
        </sprite>
      ))}
    </group>
  );
}
