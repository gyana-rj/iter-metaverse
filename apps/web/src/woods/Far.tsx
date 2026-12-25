import { useFrame } from '@react-three/fiber';
import { use, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { air, picture } from './air.ts';

/** Overcast by day; at night grey-green with small stars wherever the trees leave a gap. Under the trees it is all fog. */
export function Heaven() {
  const ref = useRef<THREE.Mesh>(null);
  const material = useMemo(() => new THREE.ShaderMaterial({
    fog: true, side: THREE.BackSide, depthWrite: false,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), night: air.night, open: air.open, time: air.time },
    vertexShader: 'varying vec3 way;\nvoid main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); gl_Position.z = gl_Position.w * 0.99999; }',
    fragmentShader: `varying vec3 way; uniform float night; uniform float open; uniform float time;\n#include <fog_pars_fragment>
      float hash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
      float cloud( vec2 p ) { return sin( p.x * 1.3 + sin( p.y * 1.7 ) ) * 0.5 + sin( p.y * 2.3 + sin( p.x * 2.9 + 1.0 ) ) * 0.3 + sin( ( p.x + p.y ) * 4.1 ) * 0.2; }
      void main() {
        vec3 d = normalize( way );
        float up = max( d.y, 0.0 ), c = cloud( d.xz / ( up + 0.25 ) * 0.8 + time * 0.004 );
        vec3 day = vec3( 0.62, 0.65, 0.655 ) * ( 1.0 + 0.05 * c ), dark = mix( vec3( 0.052, 0.064, 0.061 ), vec3( 0.010, 0.0145, 0.016 ), smoothstep( 0.0, 0.8, up ) ) * ( 1.0 + 0.2 * c );
        vec3 q = d * 150.0, id = floor( q );
        float h = hash( id ), star = step( 0.972, h ) * smoothstep( 0.4, 0.05, length( fract( q ) - 0.5 ) ) * ( 0.25 + 0.75 * hash( id + 7.0 ) );
        gl_FragColor = vec4( mix( day, dark + star * vec3( 0.75, 0.82, 0.8 ) * smoothstep( 0.06, 0.4, up ), night ), 1.0 );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( fogColor, gl_FragColor.rgb, smoothstep( 0.02, 0.42, up ) * open );
        #include <grade_fragment>
      }`,
  }), []);
  useFrame(({ camera }) => ref.current!.position.copy(camera.position));
  return <mesh ref={ref} material={material} renderOrder={3} frustumCulled={false}><sphereGeometry args={[500, 32, 16]} /></mesh>;
}

/** Distance from the middle, height of the hills, and how much of each layer is lost in the fog. */
const RIDGES = [[205, 58, 0.34, 1], [280, 120, 0.55, 1.4], [375, 205, 0.72, 1.9], [480, 310, 0.85, 2.5]] as const;
function ridge(radius: number, height: number, size: number, seed: number) {
  const n = 200, at: number[] = [], uv: number[] = [], index: number[] = [], tall = 15 * size, repeat = Math.round((radius * Math.PI * 2) / (120 * size));
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, wave = 0.5 + 0.28 * Math.sin(a * 3 + seed) + 0.16 * Math.sin(a * 7 + seed * 2.3) + 0.1 * Math.sin(a * 17 + seed * 4.1);
    // The valley opens to the east: the nearer hills step aside there.
    const east = Math.max(0, Math.cos(a)) ** 6, y = height * (0.45 + 0.75 * wave) * (1 - (radius < 300 ? 0.85 : 0.35) * east), x = 2000 + Math.cos(a) * radius, z = Math.sin(a) * radius;
    for (const [h, v] of [[-40, 1], [y, 1], [y + tall, 0]] as const) { at.push(x, h, z); uv.push((i / n) * repeat, v); }
    if (i) for (const k of [0, 1]) { const b = i * 3 + k; index.push(b - 3, b, b + 1, b - 3, b + 1, b - 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** Layers of forested hills, each paler than the one before. The treeline is a picture of the Blender trees. */
export function Ridges() {
  const line = use(picture('woods-ridge'));
  const layers = useMemo(() => RIDGES.map(([radius, height, lost, size], i) => ({
    geometry: ridge(radius, height, size, i * 1.7 + 1),
    material: new THREE.ShaderMaterial({
      fog: true, side: THREE.DoubleSide,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), line: { value: line }, lost: { value: lost }, night: air.night, open: air.open },
      vertexShader: 'varying vec2 vUv; varying float vHigh;\nvoid main() { vUv = uv; vHigh = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `varying vec2 vUv; varying float vHigh; uniform sampler2D line; uniform float lost; uniform float night; uniform float open;\n#include <fog_pars_fragment>
        void main() {
          vec4 t = texture2D( line, vec2( vUv.x, min( vUv.y, 0.985 ) ) );
          if ( vUv.y < 0.98 && t.a < 0.45 ) discard;
          vec3 tree = vUv.y < 0.98 ? t.rgb * 1.15 : vec3( 0.012, 0.024, 0.016 );
          gl_FragColor = vec4( mix( tree, vec3( 0.004, 0.006, 0.006 ), night ), 1.0 );
          #include <colorspace_fragment>
          float low = 1.0 - smoothstep( -6.0, ${(10 + height * 0.5).toFixed(1)}, vHigh );
          gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1.0 - ( 1.0 - lost ) * ( 1.0 - 0.75 * low ) * open );
          #include <grade_fragment>
        }`,
    }),
  })), [line]);
  return layers.map((l, i) => <mesh key={i} geometry={l.geometry} material={l.material} renderOrder={2 + i * 0.1} frustumCulled={false} />);
}
