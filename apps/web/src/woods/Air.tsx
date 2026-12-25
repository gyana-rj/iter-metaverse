import { BRIDGE, CLEARING, STREAM, smooth, woodsHeight } from '@iter/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { me } from '../net.ts';
import { get, isDark, useStore } from '../store.ts';
import { showGrade } from '../world/grading.ts';
import { air, openness } from './air.ts';

const col = (c: string) => new THREE.Color(c);
/** Under the trees and in the open, by day and at night. Fog colours are sampled from the reference photos. */
const DAY = { shut: { fog: col('#737b73'), haze: 0.03, hemi: 1.4, key: 0.42 }, open: { fog: col('#d5dad8'), haze: 0.0115, hemi: 2.7, key: 1.15 } };
const NIGHT = { shut: { fog: col('#070b0b'), haze: 0.03, hemi: 0.34, key: 0.12 }, open: { fog: col('#38423f'), haze: 0.0125, hemi: 0.42, key: 0.2 } };
const SKY = [col('#e2e9e6'), col('#7d95a3')] as const, SOIL = [col('#5c5a42'), col('#20241f')] as const, KEY = [col('#f1f0e6'), col('#93a9bd')] as const;
const fogs = [col('#000'), col('#000')] as const, head = new THREE.Vector3();
const lerp = THREE.MathUtils.lerp;

/** Light, fog and the numbers every shader of the woods shares. Only mounted while you are there. */
export function Air() {
  const evening = useStore(isDark), scene = useThree((s) => s.scene), fog = useMemo(() => new THREE.FogExp2('#8b928a', 0.03), []);
  const clear = useRef(0), hemi = useRef<THREE.HemisphereLight>(null), key = useRef<THREE.DirectionalLight>(null);
  useMemo(() => { air.night.value = evening ? 1 : 0; air.open.value = openness(me.x, me.z); air.base.value = woodsHeight(me.x, me.z); }, []);
  useFrame(({ camera, clock }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), slow = 1 - Math.exp(-1.6 * dt), { x, z } = camera.position;
    air.time.value = clock.elapsedTime;
    air.night.value += (Number(evening) - air.night.value) * (1 - Math.exp(-2.5 * dt));
    air.open.value += (openness(x, z) - air.open.value) * slow;
    air.base.value += (woodsHeight(x, z) - air.base.value) * slow;
    const n = air.night.value, o = air.open.value;
    showGrade('woods');
    scene.fog = fog; // every frame, because the campus takes its own fog away after this has mounted
    fogs[0].copy(DAY.shut.fog).lerp(DAY.open.fog, o);
    fogs[1].copy(NIGHT.shut.fog).lerp(NIGHT.open.fog, o);
    fog.color.copy(fogs[0]).lerp(fogs[1], n);
    fog.density = lerp(lerp(DAY.shut.haze, DAY.open.haze, o), lerp(NIGHT.shut.haze, NIGHT.open.haze, o), n);
    // With all five lanterns burning, the fog leaves the clearing.
    clear.current += (Number(get().light.done) * (1 - smooth(20, 45, Math.hypot(x - CLEARING.x, z - CLEARING.z))) - clear.current) * (1 - Math.exp(-0.5 * dt));
    fog.density *= 1 - 0.65 * clear.current;
    const h = hemi.current!, k = key.current!, moon = 1 + 2.2 * clear.current;
    h.color.copy(SKY[0]).lerp(SKY[1], n);
    h.groundColor.copy(SOIL[0]).lerp(SOIL[1], n);
    h.intensity = lerp(lerp(DAY.shut.hemi, DAY.open.hemi, o), lerp(NIGHT.shut.hemi, NIGHT.open.hemi, o), n) * moon;
    k.color.copy(KEY[0]).lerp(KEY[1], n);
    k.intensity = lerp(lerp(DAY.shut.key, DAY.open.key, o), lerp(NIGHT.shut.key, NIGHT.open.key, o), n) * moon;
    // Only the game's own camera looks at the player; a pinned one must not cut a hole in the trees.
    head.set(me.x, me.y + 1.6, me.z);
    const away = head.distanceTo(camera.position);
    camera.updateMatrixWorld();
    head.project(camera);
    air.focus.value = Math.hypot(head.x, head.y) < 0.05 && head.z < 1 ? away : 0;
  }, -0.45);
  return (
    <>
      <hemisphereLight ref={hemi} />
      <directionalLight ref={key} position={[-0.4, 1, 0.35]} />
    </>
  );
}

const soft = () => {
  const el = document.createElement('canvas');
  el.width = el.height = 64;
  const c = el.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.42)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(el);
};
let spot: THREE.Texture | undefined;
export const softSpot = () => (spot ??= soft());
/** Pale fog to stand behind something dark, which at night would otherwise be black on black. */
export function fogBehind(w: number, h: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: softSpot(), color: '#5d716c', transparent: true, depthWrite: false, opacity: 0 }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}
/** Puts it `off` metres behind a spot as the camera sees it. */
export function setFog(fog: ReturnType<typeof fogBehind>, camera: THREE.Camera, x: number, y: number, z: number, off: number, opacity: number) {
  const dx = x - camera.position.x, dz = z - camera.position.z, d = Math.hypot(dx, dz) || 1;
  fog.position.set(x + (dx / d) * off, y, z + (dz / d) * off);
  fog.rotation.y = Math.atan2(-dx, -dz);
  fog.material.opacity = opacity;
  fog.visible = opacity > 0;
}
const seeds = (n: number) => { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return new THREE.InstancedBufferAttribute(a, 4); };

/** Drifting sheets of fog that stay around the camera and thin out before it reaches them. */
export function Sheets({ count }: { count: number }) {
  const { geometry, material } = useMemo(() => {
    const plane = new THREE.PlaneGeometry(1, 1), geometry = new THREE.InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.setAttribute('uv', plane.getAttribute('uv'));
    geometry.setAttribute('seed', seeds(count));
    geometry.instanceCount = count;
    const material = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), spot: { value: softSpot() }, time: air.time, base: air.base, open: air.open, night: air.night },
      vertexShader: `attribute vec4 seed; uniform float time; uniform float base; varying vec2 vUv; varying float vShow;
        void main() {
          vUv = uv;
          const float wide = 62.0;
          vec3 at = vec3( seed.x * wide + time * ( 0.25 + seed.z * 0.3 ), 0.0, seed.y * wide + time * 0.12 );
          at.xz = mod( at.xz - cameraPosition.xz, wide ) - wide * 0.5 + cameraPosition.xz;
          at.y = base + 0.7 + seed.w * 2.6;
          vec3 way = cameraPosition - at;
          float far = length( way.xz );
          vShow = smoothstep( 3.0, 10.0, far ) * ( 1.0 - smoothstep( 20.0, 30.0, far ) );
          vec2 d = way.xz / max( far, 0.01 );
          vec2 p = position.xy * vec2( 13.0 + seed.z * 9.0, 2.6 + seed.w * 2.6 );
          gl_Position = projectionMatrix * viewMatrix * vec4( at + vec3( d.y * p.x, p.y, - d.x * p.x ), 1.0 );
        }`,
      fragmentShader: `uniform sampler2D spot; uniform float open; uniform float night; varying vec2 vUv; varying float vShow;\n#include <fog_pars_fragment>
        void main() { gl_FragColor = vec4( fogColor * mix( 1.06, 1.35, night ), texture2D( spot, vUv ).a * vShow * mix( 0.3, 0.16, open ) * mix( 1.0, 0.6, night ) );
          #include <grade_fragment>
        }`,
    });
    return { geometry, material };
  }, [count]);
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />;
}

/** Needles falling in a box that moves with the camera. */
export function Needles() {
  const { geometry, material } = useMemo(() => {
    const n = 260, geometry = new THREE.BufferGeometry(), a = new Float32Array(n * 3);
    for (let i = 0; i < a.length; i++) a[i] = Math.random();
    geometry.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const material = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: air.time, night: air.night, open: air.open },
      vertexShader: `uniform float time; varying float vShow; varying float vTurn;
        void main() {
          const vec3 room = vec3( 18.0, 8.0, 18.0 );
          vec3 at = position * room + vec3( sin( time * 0.7 + position.y * 40.0 ) * 0.4, - time * ( 0.35 + position.x * 0.3 ), cos( time * 0.5 + position.x * 30.0 ) * 0.4 );
          at = mod( at - cameraPosition, room ) - room * 0.5 + cameraPosition;
          vec4 mv = viewMatrix * vec4( at, 1.0 );
          vShow = smoothstep( 0.8, 2.0, - mv.z ) * ( 1.0 - smoothstep( 6.0, 9.0, - mv.z ) );
          vTurn = time * ( 1.0 + position.z ) + position.x * 20.0;
          gl_PointSize = 26.0 / max( 1.0, - mv.z );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying float vShow; varying float vTurn; uniform float night; uniform float open;
        void main() {
          vec2 p = gl_PointCoord - 0.5;
          float c = cos( vTurn ), s = sin( vTurn );
          p = mat2( c, -s, s, c ) * p;
          if ( abs( p.y ) > 0.09 || abs( p.x ) > 0.48 ) discard;
          gl_FragColor = vec4( mix( vec3( 0.12, 0.085, 0.04 ), vec3( 0.05, 0.034, 0.016 ), night ), vShow * 0.8 * ( 1.0 - 0.8 * open ) );
          #include <colorspace_fragment>
        }`,
    });
    return { geometry, material };
  }, []);
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={6} />;
}

/** A few fireflies over the banks, at night only. */
export function Fireflies() {
  const { geometry, material } = useMemo(() => {
    const line = STREAM.filter(([x]) => x < 2086), at: number[] = [], seed: number[] = [];
    for (let i = 0; i < 64; i++) {
      const near = i < 26, [x, z] = near ? [BRIDGE.x + (Math.random() - 0.5) * 18, BRIDGE.z + (Math.random() - 0.5) * 12] : line[Math.floor(Math.random() * line.length)]!, px = x + (Math.random() - 0.5) * 9, pz = z + (Math.random() - 0.5) * 9;
      at.push(px, woodsHeight(px, pz) + 0.5 + Math.random() * 1.7, pz);
      seed.push(Math.random() * 6.28);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    geometry.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: air.time, spot: { value: softSpot() } },
      vertexShader: `attribute float seed; uniform float time; varying float vGlow;
        void main() {
          vec3 p = position + vec3( sin( time * 0.6 + seed ), 0.45 * sin( time * 0.9 + seed * 3.0 ), cos( time * 0.5 + seed * 2.0 ) ) * 0.7;
          vec4 mv = viewMatrix * vec4( p, 1.0 );
          vGlow = pow( max( 0.0, sin( time * ( 0.7 + fract( seed ) * 0.6 ) + seed * 5.0 ) ), 3.0 ) * exp( mv.z * 0.035 );
          gl_PointSize = 150.0 / max( 1.0, - mv.z );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'uniform sampler2D spot; varying float vGlow;\nvoid main() { float a = texture2D( spot, gl_PointCoord ).a; gl_FragColor = vec4( vec3( 0.75, 1.0, 0.3 ) * ( a * a * 1.6 ), a * vGlow ); }',
    });
    return { geometry, material };
  }, []);
  return <points geometry={geometry} material={material} renderOrder={7} />;
}
