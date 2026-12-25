import { LAMPS, campDistance, smooth, woodsHeight } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type Body, me, remotes } from '../net.ts';
import { useStore } from '../store.ts';
import { air } from './air.ts';
import { softSpot } from './Air.tsx';
import { URL } from './Flora.tsx';

const MOST = 60, WARM = '#ffae64';
/** How many of the nearest lanterns and lamps are real lights at night; the rest only glow. The first is always your own. */
const LIGHTS = { high: [2, 2], balanced: [1, 1], low: [0, 1] } as const;
/** Light of an old path lamp, 1.9 m up and hanging towards the path. */
const lamps = LAMPS.map((l) => ({ x: l.x + Math.sin(l.yaw) * 0.46, y: woodsHeight(l.x, l.z) + 2.02, z: l.z + Math.cos(l.yaw) * 0.46, on: true, near: 0, torch: false }));
const at = new THREE.Vector3(), o = new THREE.Object3D(), tint = new THREE.Color();

/** Everyone's hand lantern, with real light for the nearest few. */
export function Lanterns() {
  const { nodes } = useGLTF(URL, false, false), quality = useStore((s) => s.quality), evening = useStore((s) => s.evening);
  const frame = useRef<THREE.InstancedMesh>(null), glass = useRef<THREE.InstancedMesh>(null), lights = useRef<THREE.Group>(null), glows = useRef<THREE.Points>(null);
  const [others, posts] = LIGHTS[quality];
  const glow = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((MOST + lamps.length) * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { spot: { value: softSpot() }, night: air.night },
      vertexShader: 'varying float vFar;\nvoid main() { vec4 mv = viewMatrix * vec4( position, 1.0 ); mv.z += 0.35; vFar = - mv.z; gl_PointSize = min( 900.0 / max( 1.0, vFar ), 260.0 ); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vFar; uniform sampler2D spot; uniform float night;\nvoid main() { float a = texture2D( spot, gl_PointCoord ).a; gl_FragColor = vec4( vec3( 1.0, 0.56, 0.2 ) * a, a * mix( 0.12, 0.5, night ) * exp( - vFar * 0.022 ) ); }',
    });
    return { g, m };
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, dots = glow.g.getAttribute('position') as THREE.BufferAttribute, held: { x: number; y: number; z: number; body: Body; near: number; torch?: boolean }[] = [];
    let n = 0, lit = 0;
    for (const body of [me, ...remotes.values()]) {
      if (body.y < -50 || n >= MOST) continue; // not in this place
      // Whoever tells the story is lit from below.
      if (body.held === 'torch') held.push({ x: body.x + Math.sin(body.yaw) * 0.42, y: body.y + 0.82, z: body.z + Math.cos(body.yaw) * 0.42, body, near: body === me ? -1 : 0, torch: true });
      if (body.held || body.seat !== undefined) continue; // hands full, or the lantern is put away
      const c = Math.cos(body.yaw), s = Math.sin(body.yaw), h = body.hand;
      // Until the student model has drawn a hand, beside the right hip.
      if (h && Math.hypot(h.x - body.x, h.z - body.z) < 1.2) at.copy(h);
      else at.set(body.x - c * 0.32 + s * 0.2, body.y + 0.95, body.z + s * 0.32 + c * 0.2);
      o.position.copy(at);
      o.rotation.set(Math.sin(t * 2.1 + n) * 0.05, body.yaw, Math.cos(t * 1.7 + n) * 0.05);
      o.updateMatrix();
      frame.current!.setMatrixAt(n, o.matrix);
      glass.current!.setMatrixAt(n, o.matrix);
      glass.current!.setColorAt(n, tint.set(body.lantern ? '#ffb866' : '#3a3630').multiplyScalar(body.lantern ? 1 + 2.4 * air.night.value : 0.5));
      n++;
      if (!body.lantern) continue;
      dots.setXYZ(lit++, at.x, at.y - 0.22, at.z);
      // The light itself hangs a little ahead of the player, or it would burn out their own clothes.
      held.push({ x: at.x + s * 0.55, y: at.y + 0.25, z: at.z + c * 0.55, body, near: body === me ? -1 : Math.hypot(at.x - me.x, at.z - me.z) });
    }
    if (evening) for (const l of lamps) dots.setXYZ(lit++, l.x, l.y, l.z);
    glow.g.setDrawRange(0, lit);
    dots.needsUpdate = true;
    for (const m of [frame.current!, glass.current!]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    held.sort((a, b) => a.near - b.near);
    const mine = held[0]?.body === me ? held.shift() : undefined;
    for (const l of lamps) l.near = Math.hypot(l.x - me.x, l.z - me.z);
    const near = [...lamps].sort((a, b) => a.near - b.near);
    lights.current!.children.forEach((c, i) => {
      const light = c as THREE.PointLight, from = i === 0 ? mine : i <= others ? held[i - 1] : near[i - 1 - others], post = i > others;
      // By the camp fire a lantern adds little, or whoever holds it would turn white.
      // Lights fade out before another lamp takes their place, so none is seen to jump.
      light.intensity = from ? (from.torch ? 1.5 : post ? 95 : 46 * (0.2 + 0.8 * smooth(2.5, 8, campDistance(from.x, from.z)))) * (1 - smooth(post ? 20 : 26, post ? 30 : 36, from.near)) * (0.12 + 0.88 * air.night.value) * (0.94 + 0.06 * Math.sin(t * 9 + i * 2) * Math.sin(t * 5.3 + i)) : 0;
      if (from) light.position.set(from.x, from.y - (post ? 0.15 : 0), from.z);
    });
  });
  const shape = (name: string) => (nodes[name] as THREE.Mesh).geometry;
  return (
    <>
      <instancedMesh ref={frame} args={[shape('hand_lantern'), undefined, MOST]} frustumCulled={false}><meshLambertMaterial vertexColors /></instancedMesh>
      <instancedMesh ref={glass} args={[shape('hand_lantern_glass'), undefined, MOST]} frustumCulled={false}><meshBasicMaterial /></instancedMesh>
      <points ref={glows} geometry={glow.g} material={glow.m} frustumCulled={false} renderOrder={8} />
      {/* By day the lamps are out, and every light that exists costs time in every pixel. */}
      <group ref={lights}>{Array.from({ length: evening ? 1 + others + posts : 1 }, (_, i) => <pointLight key={i} color={WARM} intensity={0} distance={26} decay={1.5} />)}</group>
    </>
  );
}
