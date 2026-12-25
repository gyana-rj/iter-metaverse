import { CAMP } from '@iter/shared';
import * as THREE from 'three';
import { air } from '../woods/air.ts';
import { softSpot } from '../woods/Air.tsx';
import { fire, strings } from './state.ts';

/** One turn through the colours takes 40 seconds, each bulb a little behind the last. */
const HUE = 'vec3 hue( float k ) { return 0.55 + 0.45 * cos( 6.283 * ( k + time * 0.025 + vec3( 0.0, 0.33, 0.67 ) ) ); }';

const quad = (count: number, foot: number, seedOf = Math.random) => {
  const plane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5 - foot, 0), g = new THREE.InstancedBufferGeometry();
  g.index = plane.index;
  g.setAttribute('position', plane.getAttribute('position'));
  g.setAttribute('uv', plane.getAttribute('uv'));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, seedOf), 4));
  g.instanceCount = count;
  return g;
};
const NOISE = `
  float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float value( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
  float cloud( vec2 p ) { return value( p ) * 0.55 + value( p * 2.1 + 3.7 ) * 0.3 + value( p * 4.3 + 9.1 ) * 0.15; }`;
/** Turned to the camera about the upright axis, in the space of the camp. */
const FACE = 'vec4 root = modelMatrix * vec4( at, 1.0 ); vec2 toCamera = normalize( cameraPosition.xz - root.xz ); root.xyz += vec3( toCamera.y * p.x, p.y, - toCamera.x * p.x ); gl_Position = projectionMatrix * viewMatrix * root;';
const shared = { time: air.time, night: air.night, power: fire.power };
/** Drawn so that thin parts add light and thick parts also cover what is behind them, or the fire would vanish in daylight. */
const covering = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

/** Tongues of flame, one behind the other. Each is a stream of noise pulled upward and cut to the shape of a flame. */
export function flames() {
  const g = quad(9, 0.04);
  const m = new THREE.ShaderMaterial({
    ...covering, uniforms: shared,
    vertexShader: `attribute vec4 seed; uniform float time; uniform float power; varying vec2 vUv; varying vec4 vSeed;
      void main() {
        vUv = uv; vSeed = seed;
        float a = seed.x * 6.283, big = 0.42 + 0.68 * seed.z;
        vec3 at = vec3( cos( a ) * 0.27 * sqrt( seed.y ), 0.09, sin( a ) * 0.27 * sqrt( seed.y ) );
        float high = mix( 0.16, 1.45, power ) * big * ( 0.93 + 0.07 * sin( time * ( 2.0 + seed.w ) + seed.x * 20.0 ) );
        vec2 p = position.xy * vec2( mix( 0.3, 0.7, power ) * ( 0.7 + 0.5 * seed.w ), high );
        ${FACE}
      }`,
    fragmentShader: `uniform float time; uniform float power; uniform float night; varying vec2 vUv; varying vec4 vSeed; ${NOISE}
      void main() {
        float y = vUv.y, x = ( vUv.x - 0.5 ) * 2.0, t = time * ( 1.0 + 0.35 * vSeed.w );
        // Bends more towards the tip.
        x += ( cloud( vec2( vSeed.x * 40.0, y * 1.3 - t * 1.1 ) ) - 0.5 ) * 1.5 * y;
        float n = cloud( vec2( x * 1.7 + vSeed.y * 30.0, y * 2.0 - t * 1.7 ) );
        float wide = 0.72 * pow( 1.0 - y, 0.8 ) * smoothstep( -0.18, 0.2, y );
        float heat = ( 1.0 - abs( x ) / max( wide, 0.001 ) ) * 0.95 + ( n - 0.5 ) * 1.55 - y * 0.42;
        float a = smoothstep( 0.0, 0.62, heat ) * smoothstep( 0.0, 0.1, y ) * smoothstep( 1.0, 0.8, y ) * smoothstep( 0.0, 0.08, power );
        vec3 c = mix( vec3( 0.75, 0.09, 0.008 ), vec3( 1.0, 0.33, 0.035 ), smoothstep( 0.05, 0.5, heat ) );
        c = mix( c, vec3( 1.25, 0.68, 0.2 ), smoothstep( 0.5, 1.15, heat + 0.25 * ( 1.0 - y ) - 0.12 ) );
        gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
        gl_FragColor = vec4( gl_FragColor.rgb * a * mix( 0.78, 0.56, night ), a * mix( 0.6, 0.34, night ) );
      }`,
  });
  return { g, m };
}

/** Thin smoke that leans with the wind and is lit from below near the fire. */
export function smoke() {
  const g = quad(16, 0.5);
  const m = new THREE.ShaderMaterial({
    ...covering, uniforms: { ...shared, spot: { value: softSpot() } },
    vertexShader: `attribute vec4 seed; uniform float time; varying vec2 vUv; varying float vLife;
      void main() {
        float life = fract( time * 0.085 + seed.x ), s = 0.35 + life * 2.1;
        vLife = life;
        vec3 at = vec3( ( seed.y - 0.5 ) * 0.3 + life * life * ( 1.3 + seed.w ) + 0.18 * sin( time * 0.5 + seed.z * 9.0 + life * 5.0 ), 0.9 + life * 5.2, ( seed.z - 0.5 ) * 0.3 + life * 0.8 );
        float turn = seed.w * 6.283 + time * ( seed.y - 0.5 ) * 0.3;
        vUv = ( uv - 0.5 ) * mat2( cos( turn ), - sin( turn ), sin( turn ), cos( turn ) ) + 0.5;
        vec2 p = position.xy * s;
        ${FACE}
      }`,
    fragmentShader: `uniform sampler2D spot; uniform float night; uniform float power; varying vec2 vUv; varying float vLife; ${NOISE}
      void main() {
        float a = texture2D( spot, vUv ).a * ( 0.45 + 0.9 * value( vUv * 4.0 + vLife * 3.0 ) ) * smoothstep( 0.0, 0.16, vLife ) * pow( 1.0 - vLife, 1.4 ) * mix( 0.24, 0.2, night );
        vec3 c = mix( vec3( 0.42, 0.43, 0.43 ), vec3( 0.03, 0.036, 0.04 ) + vec3( 0.5, 0.2, 0.06 ) * power * pow( 1.0 - vLife, 5.0 ), night );
        gl_FragColor = vec4( c, 1.0 );
        #include <colorspace_fragment>
        gl_FragColor = vec4( gl_FragColor.rgb * a, a );
      }`,
  });
  return { g, m };
}

/** Sparks that climb, sway and go out. */
export function sparks() {
  const g = quad(26, 0.5);
  const m = new THREE.ShaderMaterial({
    ...covering, uniforms: shared,
    vertexShader: `attribute vec4 seed; uniform float time; uniform float power; varying vec2 vUv; varying float vGlow;
      void main() {
        vUv = uv;
        float life = fract( time * ( 0.22 + 0.2 * seed.w ) + seed.x ), a = seed.y * 6.283;
        vec3 at = vec3( cos( a ) * ( 0.12 + 0.35 * life * seed.z ), 0.3 + life * ( 1.2 + 2.2 * seed.z ) * ( 0.5 + 0.5 * power ), sin( a ) * ( 0.12 + 0.35 * life * seed.z ) );
        at.xz += vec2( sin( time * 2.3 + seed.x * 30.0 + life * 6.0 ), cos( time * 1.9 + seed.y * 30.0 + life * 5.0 ) ) * 0.16 * life;
        at.x += life * life * 0.7;
        // Only some of them fly at a time, and fewer as the fire dies.
        vGlow = pow( 1.0 - life, 1.2 ) * smoothstep( 0.0, 0.06, life ) * step( seed.z, 0.12 + 0.8 * power );
        vec2 p = position.xy * 0.026 * ( 0.6 + 0.8 * seed.w ) * vec2( 1.0, 1.5 );
        ${FACE}
      }`,
    fragmentShader: `varying vec2 vUv; varying float vGlow;
      void main() {
        float a = smoothstep( 0.5, 0.1, length( vUv - 0.5 ) ) * vGlow;
        gl_FragColor = vec4( mix( vec3( 1.0, 0.16, 0.02 ), vec3( 1.6, 0.8, 0.3 ), vGlow ), 1.0 );
        #include <colorspace_fragment>
        gl_FragColor = vec4( gl_FragColor.rgb * a, a * 0.4 );
      }`,
  });
  return { g, m };
}

/** The light that hangs in the mist round the fire and round each bulb. `spots` holds x, y, z and size. The first is the fire. */
export function halos(spots: readonly (readonly [number, number, number, number])[], tint: { value: THREE.Color }) {
  const g = quad(spots.length, 0.5);
  g.setAttribute('spotAt', new THREE.InstancedBufferAttribute(new Float32Array(spots.flat()), 4));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared, spot: { value: softSpot() }, tint, glow: { value: 1 }, ...strings },
    vertexShader: `attribute vec4 spotAt; varying vec2 vUv; varying float vFire; varying float vFar; varying vec3 vTint; uniform float time; uniform float party; uniform vec3 tint;
      ${HUE}
      void main() {
        vTint = mix( tint, hue( mod( float( gl_InstanceID - 1 ), 13.0 ) / 13.0 ), party );
        vUv = uv; vFire = float( gl_InstanceID == 0 );
        vec4 root = viewMatrix * modelMatrix * vec4( spotAt.xyz, 1.0 );
        // From far off the glow spreads and lifts, as it does in mist, so it can be found from the meadow.
        vFar = vFire * smoothstep( 10.0, 28.0, - root.z );
        root.xy += position.xy * spotAt.w * ( 1.0 + vFar );
        root.z += vFire * 1.2 + 0.05; // in front of the logs and the bulbs themselves
        gl_Position = projectionMatrix * root;
      }`,
    fragmentShader: `uniform sampler2D spot; uniform float night; uniform float glow; uniform float lit; varying vec2 vUv; varying float vFire; varying float vFar; varying vec3 vTint;
      void main() { float a = texture2D( spot, vUv ).a; gl_FragColor = vec4( mix( vTint, vec3( 1.0, 0.42, 0.12 ), vFire ), a * a * mix( lit, night, vFire ) * mix( 0.5, ( 0.5 + 0.35 * vFar ) * glow, vFire ) ); }`,
  });
  return { g, m };
}
export const bulbs = () => new THREE.ShaderMaterial({
  uniforms: { time: air.time, ...strings },
  vertexShader: `uniform float time; uniform float party; uniform float lit; varying vec3 vColor; ${HUE}
    void main() { vColor = mix( vec3( 0.3, 0.28, 0.23 ), mix( vec3( 3.0, 1.75, 0.75 ), hue( uv.x ) * 2.4 + 0.15, party ), lit ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: 'varying vec3 vColor;\nvoid main() { gl_FragColor = vec4( vColor, 1.0 );\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
});

/** A little steam over each cup. `cups` holds x, y, z and a number of its own, moved every frame. */
export function steam(most: number) {
  const g = quad(most * 3, 0.5), cups = new THREE.InstancedBufferAttribute(new Float32Array(most * 12), 4);
  g.setAttribute('cup', cups);
  const m = new THREE.ShaderMaterial({
    ...covering, uniforms: { ...shared, spot: { value: softSpot() } },
    vertexShader: `attribute vec4 seed; attribute vec4 cup; uniform float time; varying vec2 vUv; varying float vShow;
      void main() {
        vUv = uv;
        float life = fract( time * 0.35 + float( gl_InstanceID ) / 3.0 + cup.w );
        vShow = smoothstep( 0.0, 0.25, life ) * ( 1.0 - life );
        vec3 at = cup.xyz + vec3( 0.02 * sin( time * 2.0 + life * 5.0 + cup.w * 9.0 ), 0.04 + 0.22 * life, 0.0 );
        vec2 p = position.xy * vec2( 0.05 + 0.07 * life, 0.1 + 0.1 * life );
        ${FACE}
      }`,
    fragmentShader: `uniform sampler2D spot; uniform float night; varying vec2 vUv; varying float vShow;
      void main() { float a = texture2D( spot, vUv ).a * vShow * 0.5; gl_FragColor = vec4( mix( vec3( 0.7 ), vec3( 0.5, 0.34, 0.22 ), night ) * a, a ); }`,
  });
  return { g, m, cups };
}
export const HEARTH = [CAMP.x, CAMP.y, CAMP.z] as const;
