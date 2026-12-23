import { COURSE, START } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { me } from '../net.ts';
import { get } from '../store.ts';
import { box, merge } from '../world/geo.ts';

/** Where to go next, if anything wants to show the way. */
function target(): { x: number; z: number } | null {
  const { lap, riding } = get();
  if (lap) return COURSE[lap.next]!;
  return riding && Math.hypot(START.x - me.x, START.z - me.z) < 45 ? START : null;
}

/** Arrow over your head. */
export function Pointer() {
  const ref = useRef<THREE.Mesh>(null);
  const arrow = useMemo(() => merge([new THREE.ConeGeometry(0.34, 0.7, 4).rotateY(Math.PI / 4).scale(1, 1, 0.4).rotateX(Math.PI / 2).translate(0, 0, 0.55), box(0.2, 0.12, 0.6)]), []);
  useFrame(({ clock }) => {
    const m = ref.current!, t = target();
    m.visible = !!t && Math.hypot(t.x - me.x, t.z - me.z) > 3;
    if (!t) return;
    m.position.set(me.x, me.y + 3 + Math.sin(clock.elapsedTime * 4) * 0.08, me.z);
    // Tipped up, so the camera behind you sees its face and not its edge.
    m.rotation.set(-0.75, Math.atan2(t.x - me.x, t.z - me.z), 0, 'YXZ');
  });
  return <mesh ref={ref} geometry={arrow}><meshBasicMaterial color="#ff7a1a" toneMapped={false} fog={false} /></mesh>;
}
