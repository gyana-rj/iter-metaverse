import { SHOPS, fromShop, shopOf } from '@iter/shared';
import * as THREE from 'three';
import { lamps, time } from './ice.ts';

/** u, height, out, how strong, and what it is: 0 steam that rises, 1 cold mist that sinks and spreads, 2 a drop that falls. */
type Source = readonly [shop: (typeof SHOPS)[number]['id'], u: number, y: number, out: number, power: number, kind: 0 | 1 | 2, many: number];
const SOURCES: readonly Source[] = [
  ['momos', -0.36, 1.42, -0.68, 1, 0, 7], ['momos', -1.02, 1.55, -0.68, 0.55, 0, 4],
  ['dahi', -0.95, 0.90, -0.62, 1, 1, 7], ['dahi', -0.2, 0.42, -0.35, 1, 1, 5], ['dahi', 0.95, 0.72, -0.72, 0.8, 1, 5],
  ['dahi', 0.45, 0.44, -0.5, 1, 2, 2], ['dahi', 1.2, 0.44, -0.5, 1, 2, 2], ['dahi', -0.6, 0.26, -0.1, 1, 2, 2],
];

/** Steam over the steamers, mist round the ice and the drops under it, in one draw. `burst` swells the steam while a lid is up. */
export function vapour(few: boolean, open: (shop: Source[0]) => boolean) {
  const spots = SOURCES.filter((s) => open(s[0]) && (!few || s[5] !== 1)).flatMap(([id, u, y, out, power, kind, many]) => Array.from({ length: few ? Math.ceil(many / 2) : many }, (_, i) => {
    const p = fromShop(shopOf(id), u, out);
    return { at: [p.x, y, p.z, power], seed: [i / many, Math.random(), Math.random(), kind] };
  }));
  const plane = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), burst = { value: 0 };
  g.index = plane.index;
  g.setAttribute('position', plane.getAttribute('position'));
  g.setAttribute('uv', plane.getAttribute('uv'));
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((s) => s.at)), 4));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(spots.flatMap((s) => s.seed)), 4));
  g.instanceCount = spots.length;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { time, lamps, burst, sky: { value: new THREE.Color(1, 1, 1) } },
    vertexShader: `attribute vec4 at; attribute vec4 seed; uniform float time; uniform float burst; varying vec2 vUv; varying float vShow; varying float vKind;
      void main() {
        vUv = uv; vKind = seed.w;
        float steam = float( seed.w < 0.5 ), drop = float( seed.w > 1.5 ), life = fract( time * mix( 0.13, 0.42, steam ) + drop * time * 0.55 + seed.x + seed.y * 0.13 ), a = seed.y * 6.283 + time * 0.1;
        vec3 p = at.xyz; vec2 size;
        if ( drop > 0.5 ) { p.y = max( 0.06, at.y - life * life * 1.9 ); p.x += ( seed.z - 0.5 ) * 0.7; size = vec2( 0.008, 0.022 ); vShow = step( life, 0.46 ); }
        else if ( steam > 0.5 ) { p += vec3( sin( time * 1.1 + a * 3.0 + life * 4.0 ) * 0.10 * life + ( seed.y - 0.5 ) * 0.22, life * ( 0.75 + 0.35 * burst ), ( seed.z - 0.5 ) * 0.22 ); size = vec2( 0.16 + 0.42 * life ) * ( 1.0 + 0.4 * burst ); vShow = smoothstep( 0.0, 0.18, life ) * pow( 1.0 - life, 1.3 ) * at.w * ( 0.55 + 0.6 * burst ); }
        else { p += vec3( cos( a ) * ( 0.15 + life * 0.75 ), - min( at.y - 0.12, life * at.y * 1.1 ), sin( a ) * ( 0.15 + life * 0.75 ) ); size = vec2( 0.4 + life * 0.7, 0.22 + life * 0.28 ); vShow = smoothstep( 0.0, 0.25, life ) * ( 1.0 - life ) * at.w * 0.42; }
        vec4 v = viewMatrix * vec4( p, 1.0 ); v.xy += position.xy * size;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `uniform float lamps; uniform float time; varying vec2 vUv; varying float vShow; varying float vKind;
      void main() {
        vec2 q = vUv - 0.5; q += 0.05 * vec2( sin( vUv.y * 11.0 + time * 1.4 ), cos( vUv.x * 9.0 - time ) ) * step( vKind, 1.5 );
        float a = pow( smoothstep( 0.5, 0.0, length( q ) ), vKind > 1.5 ? 0.4 : 1.4 ) * vShow * ( vKind > 1.5 ? 0.8 : 0.6 );
        gl_FragColor = vec4( mix( vec3( 0.92, 0.95, 0.97 ), vec3( 0.62, 0.55, 0.46 ), lamps * float( vKind < 0.5 ) ) * mix( 1.0, 0.75, lamps ), 1.0 );
        #include <colorspace_fragment>
        gl_FragColor = vec4( gl_FragColor.rgb * a, a );
      }`,
  });
  return { geometry: g, material: m, burst };
}
