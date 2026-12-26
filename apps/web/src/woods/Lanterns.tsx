import { LAMPS, campDistance, cosmetic, smooth, woodsHeight } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type Body, me, remotes } from '../net.ts';
import { get, isDark, useStore } from '../store.ts';
import { air } from './air.ts';
import { softSpot } from './Air.tsx';
import { URL } from './Flora.tsx';
import { dim, lampLit } from './wild.ts';

const MOST = 60, WARM = '#ffae64', GLOW = new THREE.Color(1, 0.56, 0.2);
/** How many of the nearest lanterns and lamps are real lights at night; the rest only glow. The first is always your own. */
const LIGHTS = { high: [2, 2], balanced: [1, 1], low: [0, 1] } as const;
/** Light of an old path lamp, 1.9 m up and hanging towards the path. */
const lamps = LAMPS.map((l, i) => ({ i, x: l.x + Math.sin(l.yaw) * 0.46, y: woodsHeight(l.x, l.z) + 2.02, z: l.z + Math.cos(l.yaw) * 0.46, torch: false }));
/** One dot of light each for lanterns, lamps and the five old ones, and three for a flame. */
const DOTS = MOST * 3 + lamps.length + 5;
const at = new THREE.Vector3(), o = new THREE.Object3D(), tint = new THREE.Color();

/** Everyone's hand lantern, with real light for the nearest few. */
export function Lanterns() {
  const { nodes } = useGLTF(URL, false, false), quality = useStore((s) => s.quality), evening = useStore(isDark);
  const frame = useRef<THREE.InstancedMesh>(null), glass = useRef<THREE.InstancedMesh>(null), lights = useRef<THREE.Group>(null), glows = useRef<THREE.Points>(null);
  const [others, posts] = LIGHTS[quality];
  const glow = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DOTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tone', new THREE.BufferAttribute(new Float32Array(DOTS * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { spot: { value: softSpot() }, night: air.night },
      vertexShader: 'attribute vec3 tone; varying vec3 vTone; varying float vFar;\nvoid main() { vTone = tone; vec4 mv = viewMatrix * vec4( position, 1.0 ); mv.z += 0.35; vFar = - mv.z; gl_PointSize = min( 900.0 / max( 1.0, vFar ), 260.0 ); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vTone; varying float vFar; uniform sampler2D spot; uniform float night;\nvoid main() { float a = texture2D( spot, gl_PointCoord ).a; gl_FragColor = vec4( vTone * a, a * mix( 0.12, 0.5, night ) * exp( - vFar * 0.022 ) ); }',
    });
    return { g, m };
  }, []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, dots = glow.g.getAttribute('position') as THREE.BufferAttribute, tones = glow.g.getAttribute('tone') as THREE.BufferAttribute, people = get().players, held: { color?: string | undefined; power: number; x: number; y: number; z: number; body: Body; near: number; torch?: boolean }[] = [];
    let n = 0, lit = 0;
    const dot = (x: number, y: number, z: number, power: number, color?: string) => { tint.set(color ?? GLOW).multiplyScalar(power); dots.setXYZ(lit, x, y, z); tones.setXYZ(lit++, tint.r, tint.g, tint.b); };
    const old = get().light.lanterns.filter((l) => l.lit).map((l) => ({ x: l.x, y: woodsHeight(l.x, l.z) + 0.72, z: l.z }));
    for (const [id, body] of [[get().myId, me] as const, ...remotes]) {
      if (body.y < -50 || n >= MOST) continue; // not in this place
      // Whoever tells the story is lit from below.
      if (body.held === 'torch') held.push({ x: body.x + Math.sin(body.yaw) * 0.42, y: body.y + 0.82, z: body.z + Math.cos(body.yaw) * 0.42, body, near: body === me ? -1 : 0, torch: true, power: 1 });
      if (body.held === 'brand') {
        // The burning end, a little ahead of the hand and above it.
        const c = Math.cos(body.yaw), s = Math.sin(body.yaw), h = body.hand && Math.hypot(body.hand.x - body.x, body.hand.z - body.z) < 1.2 ? body.hand : at.set(body.x - c * 0.25 + s * 0.35, body.y + 1.35, body.z + s * 0.25 + c * 0.35);
        at.set(h.x + s * 0.24, h.y + 0.6, h.z + c * 0.24);
        for (let k = 0; k < 3; k++) dot(at.x + Math.sin(t * 7 + k * 2 + n) * 0.03 * k, at.y + k * 0.1 + Math.sin(t * 11 + k) * 0.02, at.z, 1.9 - k * 0.45, k ? '#ff7a22' : '#ffc070');
        held.push({ x: at.x + s * 0.3, y: at.y + 0.2, z: at.z + c * 0.3, body, near: body === me ? -1 : Math.hypot(at.x - me.x, at.z - me.z), color: '#ff9440', power: 1.1 + 0.1 * Math.sin(t * 13) * Math.sin(t * 8.3) });
      }
      if (body.held || body.seat !== undefined) continue; // hands full, or the lantern is put away
      const c = Math.cos(body.yaw), s = Math.sin(body.yaw), h = body.hand;
      // Until the student model has drawn a hand, beside the right hip.
      if (body.staff) at.copy(body.staff);
      else if (h && Math.hypot(h.x - body.x, h.z - body.z) < 1.2) at.copy(h);
      else at.set(body.x - c * 0.32 + s * 0.2, body.y + 0.95, body.z + s * 0.32 + c * 0.2);
      const color = cosmetic(people.find((p) => p.id === id)?.look ?? {}, 'lantern')?.value, power = body === me ? dim() : 1;
      o.position.copy(at);
      o.scale.setScalar(body.staff ? 0 : 1); // the Guardian's hangs in the head of the staff
      o.rotation.set(Math.sin(t * 2.1 + n) * 0.05, body.yaw, Math.cos(t * 1.7 + n) * 0.05);
      o.updateMatrix();
      frame.current!.setMatrixAt(n, o.matrix);
      glass.current!.setMatrixAt(n, o.matrix);
      glass.current!.setColorAt(n, tint.set(body.lantern ? color ?? '#ffb866' : '#3a3630').multiplyScalar(body.lantern ? (1 + 2.4 * air.night.value) * power : 0.5));
      n++;
      if (!body.lantern) continue;
      dot(at.x, at.y - (body.staff ? 0 : 0.22), at.z, power, color);
      // The light itself hangs a little ahead of the player, or it would burn out their own clothes.
      const ahead = body.staff ? 2.2 : 0.55;
      held.push({ x: at.x + s * ahead, y: body.staff ? body.y + 1.3 : at.y + 0.25, z: at.z + c * ahead, body, near: body === me ? -1 : Math.hypot(at.x - me.x, at.z - me.z), color, power: body.staff ? power * 0.8 : power });
    }
    if (evening) for (const l of lamps) dot(l.x, l.y, l.z, lampLit(LAMPS[l.i]!.x, LAMPS[l.i]!.z));
    // An old one that is out still glimmers a little, or nobody would find it.
    get().light.lanterns.forEach((l, i) => dot(l.x, woodsHeight(l.x, l.z) + 0.72, l.z, l.lit ? 1.3 : 0.2 + 0.08 * Math.sin(t * 0.8 + i * 2)));
    glow.g.setDrawRange(0, lit);
    dots.needsUpdate = tones.needsUpdate = true;
    for (const m of [frame.current!, glass.current!]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    held.sort((a, b) => a.near - b.near);
    const mine = held[0]?.body === me ? held.shift() : undefined;
    // The old lanterns that burn count as lamps, a little higher so that they light more than the grass.
    const near = [...lamps.map((l) => ({ ...l, power: lampLit(LAMPS[l.i]!.x, LAMPS[l.i]!.z), color: undefined })), ...old.map((l) => ({ ...l, y: l.y + 0.7, power: 1, torch: false, color: undefined }))].map((l) => ({ ...l, near: Math.hypot(l.x - me.x, l.z - me.z) })).sort((a, b) => a.near - b.near);
    lights.current!.children.forEach((c, i) => {
      const light = c as THREE.PointLight, from = i === 0 ? mine : i <= others ? held[i - 1] : near[i - 1 - others], post = i > others;
      // By the camp fire a lantern adds little, or whoever holds it would turn white.
      // Lights fade out before another lamp takes their place, so none is seen to jump.
      light.intensity = from ? (from.torch ? 1.5 : post ? 95 : 46 * (0.2 + 0.8 * smooth(2.5, 8, campDistance(from.x, from.z)))) * (1 - smooth(post ? 20 : 26, post ? 30 : 36, from.near)) * (0.12 + 0.88 * air.night.value) * (0.94 + 0.06 * Math.sin(t * 9 + i * 2) * Math.sin(t * 5.3 + i)) * from.power : 0;
      if (from) light.color.set(from.color ?? WARM);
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
