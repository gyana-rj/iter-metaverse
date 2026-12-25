import { SHOP_ZONES, ZONES as PLACES } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { makeLabel } from './labels.ts';
import { me } from '../net.ts';
import { blocked } from './occlusion.ts';

const ZONES = [...PLACES, ...SHOP_ZONES], HEIGHT = 1.7, SMALL = 0.62, PER_FRAME = 3, MIN_VISIBLE = 0.9;
const right = new THREE.Vector3(), up = new THREE.Vector3(), point = new THREE.Vector3();

/** The shops stand close together, so their labels are smaller. */
const high = (i: number) => (i < PLACES.length ? HEIGHT : SMALL);

/** How much of a label the camera can see, from a 5 x 3 grid of points across it. */
function visiblePart(camera: THREE.Camera, at: THREE.Vector3, width: number, height: number) {
  right.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(width / 2);
  up.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(height / 2);
  let seen = 0;
  for (const u of [-0.95, -0.5, 0, 0.5, 0.95]) for (const v of [-0.9, 0, 0.9]) if (!blocked(camera.position, point.copy(at).addScaledVector(right, u).addScaledVector(up, v))) seen++;
  return seen / 15;
}

/** Floating zone names, hidden when far away, right on top of you, or mostly behind a building. */
export function Markers() {
  const group = useRef<THREE.Group>(null), clear = useRef(ZONES.map(() => false)), turn = useRef(0);
  const labels = useMemo(() => ZONES.map((z) => makeLabel(z.label, { size: 44, border: 'rgba(242,177,52,0.9)' })), []);
  useFrame(({ clock, camera }, dt) => {
    // A few labels per frame is plenty: each one is checked several times a second.
    for (let n = 0; n < PER_FRAME; n++) {
      const i = (turn.current = (turn.current + 1) % ZONES.length), s = group.current!.children[i]!;
      clear.current[i] = visiblePart(camera, s.position, high(i) * labels[i]!.aspect, high(i)) >= MIN_VISIBLE;
    }
    group.current!.children.forEach((s, i) => {
      const z = ZONES[i]!, d = Math.hypot(z.x - me.x, z.z - me.z);
      const m = (s as THREE.Sprite).material, show = clear.current[i]! && d > 9 && d < 130 && camera.position.distanceTo(s.position) > 14;
      m.opacity = THREE.MathUtils.clamp(m.opacity + (show ? dt : -dt) * 5, 0, 1);
      s.visible = m.opacity > 0;
      s.position.y = z.markerHeight + Math.sin(clock.elapsedTime * 1.3 + i) * 0.25;
    });
  });
  return (
    <group ref={group}>
      {ZONES.map((z, i) => (
        <sprite key={z.id} position={[z.x, z.markerHeight, z.z]} scale={[high(i) * labels[i]!.aspect, high(i), 1]}>
          <spriteMaterial map={labels[i]!.texture} opacity={0} fog={false} toneMapped={false} depthWrite={false} />
        </sprite>
      ))}
    </group>
  );
}
