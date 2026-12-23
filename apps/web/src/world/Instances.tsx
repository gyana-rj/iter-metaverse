import type { Prop } from '@iter/shared';
import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';

/** Many copies of one geometry in a single draw call, optionally each with its own paint. */
export function Instances({ items, geometry, shadow = true, y = 0, colors, children }: {
  items: readonly Prop[]; geometry: THREE.BufferGeometry; shadow?: boolean; y?: number; colors?: readonly string[]; children: React.ReactNode;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D(), m = ref.current!, c = new THREE.Color();
    items.forEach(([x, z, yaw, scale], i) => {
      o.position.set(x, y, z);
      o.rotation.y = yaw;
      o.scale.setScalar(scale);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (colors) m.setColorAt(i, c.set(colors[i % colors.length]!));
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [items, y, colors]);
  return <instancedMesh ref={ref} args={[geometry, undefined, items.length]} castShadow={shadow} receiveShadow>{children}</instancedMesh>;
}
