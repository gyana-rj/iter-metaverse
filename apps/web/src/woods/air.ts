import { BRIDGE, CLEARING, HUT, MEADOW, smooth } from '@iter/shared';
import * as THREE from 'three';
import { packed } from '../world/textures.ts';
import '../world/grading.ts'; // adds the chunks the shaders of the woods end with

/** What every shader of the woods shares. Air.tsx moves these once a frame. */
export const air = {
  time: { value: 0 },
  /** Ground height under the player: fog lies thickest there and closes again over the treetops. */
  base: { value: 4 },
  /** 0 under the trees, 1 where the canopy opens. */
  open: { value: 1 },
  /** 0 by day, 1 at night. */
  night: { value: 0 },
  /** Metres from the camera to the player when it looks at them, else 0. Trunks in between turn see-through. */
  focus: { value: 0 },
};

/** How open the sky is at a spot. */
export const openness = (x: number, z: number) => Math.max(
  1 - smooth(13, 31, Math.hypot(x - MEADOW.x, z - MEADOW.z)), 0.95 * (1 - smooth(11, 27, Math.hypot(x - CLEARING.x, z - CLEARING.z))),
  1 - smooth(5, 20, Math.hypot(x - 2083, z - 8)), 0.45 * (1 - smooth(4, 16, Math.hypot(x - BRIDGE.x, z - BRIDGE.z))), 0.35 * (1 - smooth(6, 15, Math.hypot(x - HUT.x, z - HUT.z))));

/** Replaces one piece of a three.js shader, and says so if an upgrade changed it. */
export function swap(source: string, from: string, to: string) {
  if (!source.includes(from)) throw new Error(`three.js changed its shaders: ${from}`);
  return source.replace(from, to);
}

export const MIST_VERTEX = '#include <fog_vertex>\nvMist = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz + cameraPosition;';
export const MIST_FRAGMENT = `
  vec3 mistWay = vMist - cameraPosition;
  float mistUp = vMist.y - mistBase, mistFar = length( mistWay );
  float drift = sin( vMist.x * 0.045 + mistTime * 0.11 + sin( vMist.z * 0.06 ) ) * 0.5 + sin( vMist.z * 0.07 - mistTime * 0.08 ) * 0.5;
  float thick = fogDensity * ( 0.78 + 0.6 * exp( - max( mistUp, 0.0 ) * 0.4 ) * ( 1.0 + 0.55 * drift ) + ( 1.0 - 0.75 * mistOpen ) * 0.8 * smoothstep( 6.0, 18.0, mistUp ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1.0 - exp( - thick * thick * mistFar * mistFar ) );
  #include <grade_fragment>`;
export const MIST_PARS = 'varying vec3 vMist; uniform float mistTime; uniform float mistBase; uniform float mistOpen;';
export const mistUniforms = { mistTime: air.time, mistBase: air.base, mistOpen: air.open };

/** Swaps the plain fog of a built-in material for the mist. */
export function addMist(shader: THREE.WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, mistUniforms);
  shader.vertexShader = `varying vec3 vMist;\n${swap(shader.vertexShader, '#include <fog_vertex>', MIST_VERTEX)}`;
  shader.fragmentShader = `${MIST_PARS}\n${swap(shader.fragmentShader, '#include <fog_fragment>', MIST_FRAGMENT)}`;
}

/** Builds the shaders of things that are not in sight yet, or the picture would halt the first time each one appears. */
export function prepare(gl: THREE.WebGLRenderer, group: THREE.Object3D, camera: THREE.Camera, scene: THREE.Scene) {
  void gl.compileAsync(group, camera, scene);
  group.traverse((o) => { const map = o instanceof THREE.Mesh && (o.material as THREE.MeshBasicMaterial).map; if (map) gl.initTexture(map); });
}

const cache = new Map<string, Promise<THREE.Texture>>();
/** The pictures the models use. They follow the glTF rule: the first row of the file is the top. */
export function picture(file: string, colour = true) {
  const known = cache.get(file);
  if (known) return known;
  const wait = packed(file).then((k): THREE.Texture | Promise<THREE.Texture> => k ?? new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/${file}.webp`)).then((t) => {
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  wait.catch(() => cache.delete(file)); // so the next visit tries again
  cache.set(file, wait);
  return wait;
}
