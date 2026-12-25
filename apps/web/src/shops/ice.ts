import { SHOPS } from '@iter/shared';
import * as THREE from 'three';

/** Shared by everything in the shops that moves or glows. */
export const lamps = { value: 0 }, time = { value: 0 };

/** Blocks standing in DAHI: u, height of the middle, out, then size along u, up and out, and a turn. */
const BLOCKS = [
  [-1.16, 0.30, -0.62, 1.02, 0.44, 0.52, 0.03], [-0.36, 0.30, -0.66, 0.52, 0.44, 0.96, -0.02], [-0.92, 0.735, -0.66, 1.08, 0.40, 0.50, -0.09],
  [-1.08, 0.30, -1.72, 0.98, 0.44, 0.54, 0.05], [-0.34, 0.30, -1.90, 0.50, 0.44, 0.98, 0.02],
  [0.92, 0.79, -0.92, 1.16, 0.44, 0.52, 0], // on the bench, under the saw
] as const;
/** Every block and cube of ice in the shop, as matrices in the world. */
export function iceInShop() {
  const s = SHOPS.find((q) => q.id === 'dahi')!, shop = new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.x, 0, s.z), o = new THREE.Object3D();
  const put = (x: number, y: number, z: number, a: number, b: number, c: number, turn: readonly [number, number, number]) => { o.position.set(x, y, z); o.scale.set(a, b, c); o.rotation.set(...turn); o.updateMatrix(); return shop.clone().multiply(o.matrix); };
  const all = BLOCKS.map(([u, y, out, a, b, c, turn]) => put(u, y, out, a, b, c, [0, turn, 0]));
  // Cubes heaped in the steel tub.
  for (let i = 0; i < 58; i++) {
    const r = 0.27 * Math.sqrt((i + 0.5) / 58), a = i * 2.39996;
    all.push(put(-1.37 + Math.cos(a) * r, 0.70 - r * r * 1.2 + (i % 3) * 0.022, Math.sin(a) * r, 0.062, 0.058, 0.062, [i * 1.3, i * 2.1, i * 0.7]));
  }
  return all;
}

/**
 * Factory ice: clear at the edges, with a cloudy core and strings of bubbles frozen into the middle, and wet outside.
 * The view is followed through the block, so the core sits inside it. On Low the same block is only a pale, shiny colour.
 */
export function iceMaterial(cheap: boolean) {
  if (cheap) return new THREE.MeshStandardMaterial({ color: '#cfe8f0', roughness: 0.12, transparent: true, opacity: 0.86, emissive: '#9fd0e4', emissiveIntensity: 0.12 });
  const m = new THREE.MeshStandardMaterial({ color: '#d6eef6', roughness: 0.05, metalness: 0, envMapIntensity: 1.5, transparent: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uLamps: lamps });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vEye; varying vec3 vSize;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          mat4 iceTo = modelMatrix * instanceMatrix;
        #else
          mat4 iceTo = modelMatrix;
        #endif
        vAt = position; vEye = ( inverse( iceTo ) * vec4( cameraPosition, 1.0 ) ).xyz;
        vSize = vec3( length( iceTo[ 0 ].xyz ), length( iceTo[ 1 ].xyz ), length( iceTo[ 2 ].xyz ) );`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vAt; varying vec3 vEye; varying vec3 vSize; uniform float uLamps;
      float iceHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
      float iceNoise( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( mix( iceHash( i ), iceHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( iceHash( i + vec3( 0, 1, 0 ) ), iceHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
          mix( mix( iceHash( i + vec3( 0, 0, 1 ) ), iceHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( iceHash( i + vec3( 0, 1, 1 ) ), iceHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // A few steps along the bent view through the block, gathering cloud.
        vec3 way = normalize( ( vAt - vEye ) * vSize ); way = normalize( way * 1.31 ) / vSize;
        vec3 far3 = ( sign( way ) * 0.5 - vAt ) / ( way + 1e-5 ); float through = max( 0.0, min( far3.x, min( far3.y, far3.z ) ) ), cloud = 0.0;
        for ( int i = 0; i < ICE_STEPS; i ++ ) {
          vec3 p = vAt + way * through * ( float( i ) + 0.5 ) / float( ICE_STEPS ), q = p * vSize;
          float core = smoothstep( 0.42, 0.12, max( abs( p.y ), max( abs( p.x ) * 0.86, abs( p.z ) ) ) );
          float streak = iceNoise( q * vec3( 9.0, 26.0, 9.0 ) + 3.0 ) * 0.7 + iceNoise( q * vec3( 34.0, 60.0, 34.0 ) ) * 0.5;
          cloud += core * smoothstep( 0.35, 0.95, streak + core * 0.35 );
        }
        cloud *= through / float( ICE_STEPS ) * 7.0;
        cloud = 1.0 - exp( - cloud * step( 0.2, vSize.x ) - 0.12 );
        // A crack or two that catch the light.
        float crack = smoothstep( 0.028, 0.0, abs( iceNoise( vAt * vSize * 5.0 + 9.0 ) - 0.52 ) ) * 0.13 * step( 0.2, vSize.x );
        diffuseColor.rgb = mix( vec3( 0.42, 0.66, 0.74 ), vec3( 0.93, 0.98, 1.0 ), clamp( cloud + crack, 0.0, 1.0 ) );
        diffuseColor.a = clamp( 0.34 + cloud * 0.62 + crack, 0.0, 0.97 );`)
      .replace('#include <opaque_fragment>', `float rim = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 3.0 );
        diffuseColor.a = clamp( diffuseColor.a + rim * 0.5 + dot( reflectedLight.directSpecular, vec3( 0.4 ) ), 0.0, 1.0 );
        outgoingLight += diffuseColor.rgb * ( rim * 0.10 + uLamps * 0.42 );
        #include <opaque_fragment>`)
      .replaceAll('ICE_STEPS', '7');
  };
  return m;
}
