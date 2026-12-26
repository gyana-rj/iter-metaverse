import { busNear } from '../bus/state.ts';
import { campusNow } from '../clock.ts';
import { crowd } from '../crowd/state.ts';
import { BARRIER, GATE_FENCES, istMinute } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type Body, angleDelta, me } from '../net.ts';
import { Bubble } from '../players/Avatar.tsx';
import { type Tints, assemble, face, useGuards } from '../players/model.ts';
import { STAND, mix, still, step } from '../players/pose.ts';
import { Rig, cloth } from '../players/rig.ts';
import { get } from '../store.ts';
import { Sign } from '../world/Buildings.tsx';
import { Loaded } from '../world/HeroGate.tsx';
import { box, merge, tint } from '../world/geo.ts';
import { type Duty, POSTS, beat, duty, gesture, greeting, isOpen } from './guards.ts';
import { GUARD_ID, callers, guardFor, guardHands, speak } from './state.ts';

const URL = `${import.meta.env.BASE_URL}models/gate.glb`;
const SHOWN = 95, FAR = 14, ASK_AGAIN = 15_000;
const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });

interface Person { skin: string; brow: string; pieces: readonly string[]; size: readonly [wide: number, tall: number] }
const GUARDS: readonly Person[] = [
  { skin: '#9c6340', brow: '#1a120e', pieces: ['shirt', 'hair_short_cap', 'moustache'], size: [1.05, 1.02] },
  { skin: '#bd8459', brow: '#1f1713', pieces: ['shirt', 'hair_long_cap'], size: [0.95, 0.96] },
  { skin: '#74442c', brow: '#8b8781', pieces: ['shirt_belly', 'hair_grey', 'moustache', 'glasses'], size: [1.07, 0.98] },
  { skin: '#4f2d1f', brow: '#050303', pieces: ['shirt', 'hair_short_cap'], size: [0.97, 1.06] },
];
/** Glasses exist only up close. */
const dressed = (k: ReturnType<typeof useGuards>, p: Person, far: boolean) => {
  const tints: Tints = { cloth: '#a5c8ea', jeans: '#232d4d', cap: '#232d4d', skin: p.skin, ...face(p.skin), brow: p.brow };
  return assemble(k, ['guard', 'guard_cap', ...p.pieces].filter((n) => !far || n !== 'glasses').map((n) => (far ? `${n}_far` : n)), tints);
};

/** One guard: the student's skeleton in uniform, idling, walking or doing their duty. */
function Guard({ n }: { n: number }) {
  const kit = useGuards(), person = GUARDS[n]!, post = POSTS[n]!;
  const { rig, near, far } = useMemo(() => { const r = new Rig(kit); return { rig: r, near: r.mesh(dressed(kit, person, false), cloth), far: r.mesh(dressed(kit, person, true), cloth) }; }, [kit, person]);
  useEffect(() => () => { near.geometry.dispose(); far.geometry.dispose(); rig.skeleton.dispose(); }, [rig, near, far]);
  const body = useMemo<Body>(() => ({ ...post, y: 0, yaw: Math.PI, anim: 0, emote: 0, emoteUntil: 0, kickAt: -Infinity, levelAt: -Infinity, riding: false, lantern: false }), [post]);
  const mind = useMemo(() => ({ motion: still(body), saluted: new Map<number, number>(), what: 'idle' as Duty, since: 0, from: STAND, shown: STAND }), [body]);
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), now = performance.now(), root = rig.root, side = n < 2 ? (n as 0 | 1) : null;
    let { what, to } = duty(body, side, callers(), now, mind.saluted);
    const bus = n < 2 ? busNear(body.x, body.z, 20) : undefined;
    if (bus && what !== 'check' && !to?.guardian) { what = n ? 'idle' : 'wave'; to = { id: 0, x: bus.pose.x, z: bus.pose.z, cleared: true }; } // one waves it through, the other watches
    if (n === 3) {
      const b = beat(Date.now() / 1000);
      Object.assign(body, { x: b.x, yaw: b.yaw, anim: b.walking ? 1 : 0 });
    }
    // Turn on the spot to someone they are dealing with; otherwise only the head follows.
    const facing = to && what !== 'idle' && (what !== 'salute' || to.guardian) && !body.anim ? Math.atan2(to.x - body.x, to.z - body.z) : n === 3 ? body.yaw : Math.PI;
    root.rotation.y += angleDelta(root.rotation.y, facing) * (1 - Math.exp(-6 * dt));
    root.position.set(body.x, 0, body.z);
    root.scale.set(person.size[0], person.size[1], person.size[0]);
    if (what === 'salute' && mind.what !== 'salute' && to?.guardian && n === guardFor(to.id)) speak(n, greeting(istMinute(campusNow() ?? Date.now())));
    if (what === 'salute' && mind.what !== 'salute' && !to?.guardian && to?.id === get().myId && get().players.find((p) => p.id === to.id)?.fees) speak(n, 'Fees paid? Very good. Carry on!');
    if (what !== mind.what) Object.assign(mind, { what, since: now, from: mind.shown });
    let pose = { ...step(mind.motion, body, 40 + n * 3, dt, now), ...gesture(what, now / 1000) };
    const want = to ? Math.max(-1.2, Math.min(1.2, angleDelta(root.rotation.y, Math.atan2(to.x - body.x, to.z - body.z)))) : 0;
    body.gaze = (body.gaze ?? 0) + (want - (body.gaze ?? 0)) * (1 - Math.exp(-5 * dt));
    pose = { ...pose, look: pose.look * (to ? 0.2 : 1) + body.gaze * 0.8, twist: pose.twist + body.gaze * 0.2 };
    const k = Math.min(1, (now - mind.since) / 280);
    mind.shown = k < 1 ? mix(mind.from, pose, k * k * (3 - 2 * k)) : pose;
    const away = camera.position.distanceTo(root.position);
    near.visible = away < FAR;
    far.visible = !near.visible;
    rig.pose(mind.shown, false, 0, 0, (now / 1000 + n * 1.1) % 3.9 < 0.13);
    if (side !== null) rig.hand((guardHands[side] ??= new THREE.Vector3()));
  });
  return <primitive object={rig.root} />;
}

/** The two booms and everything around them that never moves. */
function Works() {
  const { nodes } = useGLTF(URL, false, false) as unknown as { nodes: Record<string, THREE.Mesh> }; // no Draco or Meshopt: drei would fetch the decoder from a CDN
  const booms = useRef<(THREE.Mesh | null)[]>([]), up = useRef(0);
  useFrame((_, dt) => {
    const want = isOpen(callers(), me.cleared) || crowd.atGate || busNear(BARRIER.x, BARRIER.z, 17) ? 1 : 0; // students who are not players only lift the boom, which stops nobody by itself
    up.current += Math.max(-dt / 0.9, Math.min(dt / 0.6, want - up.current));
    const a = up.current * up.current * (3 - 2 * up.current) * 1.42;
    booms.current.forEach((b, i) => b?.rotation.set(0, i ? Math.PI : 0, a, 'YXZ'));
  });
  return (
    <group position={[BARRIER.x, 0, BARRIER.z]}>
      <mesh geometry={nodes.gate_kit!.geometry} material={paint} castShadow receiveShadow />
      {[-4.35, 4.35].map((x, i) => <mesh key={x} ref={(m) => { booms.current[i] = m; }} geometry={nodes.boom!.geometry} material={paint} position={[x, 0.95, i ? 0.12 : 0]} castShadow />)}
      <Sign text="SHOW YOUR ID" bg="#b4291f" x={-3} y={1.8} z={-4.23} yaw={Math.PI} width={1.3} height={0.44} />
      <Sign text="College ID or gate pass" bg="#1c2440" x={-3} y={1.36} z={-4.23} yaw={Math.PI} width={1.3} height={0.3} />
      <Sign text="GATE PASS" bg="#1c2440" x={-6.3} y={2.2} z={-4.262} yaw={Math.PI} width={1.7} height={0.26} />
    </group>
  );
}

/** Railings across the other ways round the gate. */
function railings() {
  const parts = GATE_FENCES.flatMap(({ solid: [x0, z0, x1, z1] }) => {
    const alongX = x1 - x0 > z1 - z0, long = alongX ? x1 - x0 : z1 - z0, mid = alongX ? (z0 + z1) / 2 : (x0 + x1) / 2, from = alongX ? x0 : z0;
    const bar = (at: number, w: number, y: number, h: number, d: number) => (alongX ? box(w, h, d, from + at, y, mid) : box(d, h, w, mid, y, from + at));
    const posts = Math.max(1, Math.round(long / 2.4)), bars = Math.round(long / 0.3);
    return [
      ...Array.from({ length: posts + 1 }, (_, i) => bar(0.06 + ((long - 0.12) * i) / posts, 0.1, 1.1, 2.2, 0.1)), bar(long / 2, long, 0.3, 0.06, 0.05), bar(long / 2, long, 1.9, 0.06, 0.05),
      ...Array.from({ length: bars }, (_, i) => bar(((i + 0.5) * long) / bars, 0.025, 1.08, 1.9, 0.025)),
    ];
  });
  return tint(merge(parts), '#2b3a5e');
}

/** The check at the Main Gate: guards, booms, booth, and the closed ways round it. */
export function MainGate() {
  const group = useRef<THREE.Group>(null), fence = useMemo(railings, []), asked = useRef(-Infinity);
  const bodies = useMemo(() => POSTS.map((p): Body => ({ ...p, y: 0.15, yaw: 0, anim: 0, emote: 0, emoteUntil: 0, kickAt: 0, levelAt: 0, riding: false, lantern: false })), []);
  useFrame(({ camera }) => {
    group.current!.visible = Math.hypot(camera.position.x - BARRIER.x, camera.position.z - BARRIER.z) < SHOWN;
    const now = performance.now();
    if (me.cleared || now - asked.current < ASK_AGAIN || Math.hypot(me.x - BARRIER.x, me.z - BARRIER.z) > 9 || me.card) return;
    asked.current = now;
    speak(guardFor(get().myId), 'ID card or gate pass, please.');
  });
  return (
    <>
      {bodies.map((b, i) => <Bubble key={i} id={GUARD_ID - i} body={b} />)}
      <group ref={group} name="gate-check">
        <mesh geometry={fence} material={paint} castShadow />
        <Sign text="CLOSED · USE THE MAIN GATE" bg="#b4291f" x={-14} y={1.35} z={-101.27} yaw={Math.PI} width={3} height={0.42} />
        <Sign text="CLOSED · USE THE MAIN GATE" bg="#b4291f" x={-42} y={1.35} z={-101.27} yaw={Math.PI} width={3} height={0.42} />
        <Loaded plain={null}><Works /></Loaded>
        <Loaded plain={null}>{GUARDS.map((_, n) => <Guard key={n} n={n} />)}</Loaded>
      </group>
    </>
  );
}
