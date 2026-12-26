import * as THREE from 'three';
import { get } from '../store.ts';

const effects = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });

/** Builds the shaders of things that are not in sight yet, or the picture would halt the first time each one appears. */
export function prepare(gl: THREE.WebGLRenderer, group: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene) {
  // A shader depends on what it draws into: on High that is the picture the effects work on, otherwise the screen.
  const was = gl.getRenderTarget();
  gl.setRenderTarget(get().quality === 'high' ? effects : null);
  const done = gl.compileAsync(group, camera, scene);
  gl.setRenderTarget(was);
  group.traverse((o) => { const map = o instanceof THREE.Mesh && (o.material as THREE.MeshBasicMaterial).map; if (map) gl.initTexture(map); });
  return done;
}
