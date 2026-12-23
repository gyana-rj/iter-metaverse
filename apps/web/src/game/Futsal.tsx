import { BALL_RADIUS, FUTSAL_RANGE, PITCH, TEAMS } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { angleDelta, ball, me, remotes } from '../net.ts';
import { bodyParts, paint } from '../players/Avatar.tsx';
import { get, useStore } from '../store.ts';
import { canvasTexture, makeLabel } from '../world/labels.ts';

const MAX_BOTS = 4, MAX_RINGS = 14;
const COLORS = TEAMS.map((t) => new THREE.Color(t.color));

/** White with dark patches, so you can see it roll. */
const ballSkin = () => canvasTexture(128, 64, (c) => {
  c.fillStyle = '#fbfbf7';
  c.fillRect(0, 0, 128, 64);
  c.fillStyle = '#1b2230';
  for (let i = 0; i < 12; i++) { c.beginPath(); c.arc((i % 4) * 32 + (Math.floor(i / 4) % 2) * 16 + 8, Math.floor(i / 4) * 22 + 10, 6, 0, 7); c.fill(); }
});

function Ball() {
  const ref = useRef<THREE.Mesh>(null), last = useRef({ x: 0, z: 0 });
  const map = useMemo(ballSkin, []), axis = useMemo(() => new THREE.Vector3(), []), turn = useMemo(() => new THREE.Quaternion(), []);
  useFrame(() => {
    const m = ref.current!, dx = ball.x - last.current.x, dz = ball.z - last.current.z, d = Math.hypot(dx, dz);
    m.position.set(ball.x, ball.y + BALL_RADIUS + 0.06, ball.z);
    if (d > 0.001 && d < 3) m.quaternion.premultiply(turn.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), d / BALL_RADIUS));
    last.current = { x: ball.x, z: ball.z };
  });
  return <mesh ref={ref}><sphereGeometry args={[BALL_RADIUS, 20, 14]} /><meshStandardMaterial map={map} roughness={0.5} /></mesh>;
}

/** A stick figure of empty joints. It is posed once per bot and copied into three instanced meshes, so all bots cost three draw calls. */
function makeRig() {
  const root = new THREE.Object3D(), joint = (x: number, y: number) => { const o = new THREE.Object3D(); o.position.set(x, y, 0); root.add(o); return o; };
  return { root, arms: [joint(0.3, 1.36), joint(-0.3, 1.36)], legs: [joint(0.12, 0.8), joint(-0.12, 0.8)] };
}

function Bots() {
  const slots = useStore((s) => s.futsal.slots), bots = useMemo(() => slots.filter((s) => s.id < 0), [slots]);
  const parts = useMemo(() => bodyParts('#ffffff', 0), []), rig = useMemo(makeRig, []);
  const torso = useRef<THREE.InstancedMesh>(null), arms = useRef<THREE.InstancedMesh>(null), legs = useRef<THREE.InstancedMesh>(null), names = useRef<THREE.Group>(null);
  const labels = useMemo(() => bots.map((b) => makeLabel(b.name, { bg: 'rgba(20,33,58,0.72)', fg: TEAMS[b.team].color })), [bots]);
  useEffect(() => () => labels.forEach((l) => l.texture.dispose()), [labels]);
  const phases = useRef<Record<number, number>>({}), yaws = useRef<Record<number, number>>({});
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), now = performance.now();
    bots.forEach(({ id, team }, i) => {
      const b = remotes.get(id);
      if (!b) return;
      if (b.anim) phases.current[id] = (phases.current[id] ?? 0) + dt * 8.5;
      const yaw = yaws.current[id] ?? b.yaw, swing = b.anim ? Math.sin(phases.current[id]!) * 0.6 : 0, kicked = (now - b.kickAt) / 260;
      rig.root.position.set(b.x, b.y, b.z);
      rig.root.rotation.y = yaws.current[id] = yaw + angleDelta(yaw, b.yaw) * (1 - Math.exp(-12 * dt));
      rig.arms.forEach((o, k) => o.rotation.set(k ? swing : -swing, 0, k ? -0.1 : 0.1));
      rig.legs.forEach((o, k) => { o.rotation.x = k && kicked < 1 ? -1.6 * Math.sin(kicked * Math.PI) : k ? -swing : swing; });
      rig.root.updateMatrixWorld(true);
      torso.current!.setMatrixAt(i, rig.root.matrixWorld);
      torso.current!.setColorAt(i, COLORS[team]!);
      for (const k of [0, 1]) {
        arms.current!.setMatrixAt(i * 2 + k, rig.arms[k]!.matrixWorld);
        arms.current!.setColorAt(i * 2 + k, COLORS[team]!);
        legs.current!.setMatrixAt(i * 2 + k, rig.legs[k]!.matrixWorld);
      }
      names.current!.children[i]?.position.set(b.x, b.y + 2.2, b.z);
    });
    for (const [m, n] of [[torso.current!, 1], [arms.current!, 2], [legs.current!, 2]] as const) {
      m.count = bots.length * n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  });
  return (
    <>
      <instancedMesh ref={torso} args={[parts.torso, paint, MAX_BOTS]} castShadow frustumCulled={false} />
      <instancedMesh ref={arms} args={[parts.arm, paint, MAX_BOTS * 2]} frustumCulled={false} />
      <instancedMesh ref={legs} args={[parts.leg, paint, MAX_BOTS * 2]} frustumCulled={false} />
      <group ref={names}>
        {bots.map((b, i) => <sprite key={b.id} scale={[0.36 * labels[i]!.aspect, 0.36, 1]}><spriteMaterial key={labels[i]!.texture.uuid} map={labels[i]!.texture} toneMapped={false} depthWrite={false} /></sprite>)}
      </group>
    </>
  );
}

/** A ring in team colours under each player. */
function Rings() {
  const rings = useRef<THREE.InstancedMesh>(null), o = useMemo(() => new THREE.Object3D(), []);
  const ring = useMemo(() => new THREE.RingGeometry(0.5, 0.68, 28).rotateX(-Math.PI / 2), []);
  useFrame(() => {
    const m = rings.current!, { slots } = get().futsal, myId = get().myId;
    let n = 0;
    for (const s of slots) {
      const b = s.id === myId ? me : remotes.get(s.id);
      if (!b || n === MAX_RINGS) continue;
      o.position.set(b.x, 0.09, b.z);
      o.updateMatrix();
      m.setMatrixAt(n, o.matrix);
      m.setColorAt(n++, COLORS[s.team]!);
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={rings} args={[ring, undefined, MAX_RINGS]} frustumCulled={false}><meshBasicMaterial toneMapped={false} /></instancedMesh>;
}

/** Hidden out of range, where the server stops sending the match. */
export function Futsal() {
  const group = useRef<THREE.Group>(null);
  useFrame(() => { group.current!.visible = Math.hypot(me.x - PITCH.x, me.z - PITCH.z) < FUTSAL_RANGE; });
  return <group ref={group}><Ball /><Bots /><Rings /></group>;
}
