import { BALL_RADIUS, FUTSAL_RANGE, HAIR_STYLES, PITCH, SKIN_TONES, TEAMS, type FutsalSlot } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ball, me, remotes } from '../net.ts';
import { Student } from '../players/Avatar.tsx';
import type { Outfit } from '../players/model.ts';
import { get, useStore } from '../store.ts';
import { canvasTexture, makeLabel } from '../world/labels.ts';

const MAX_RINGS = 14;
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

/** Hair and skin picked from the bot's number, so everyone sees the same one. */
function Bot({ id, name, team }: FutsalSlot) {
  const body = remotes.get(id), { color } = TEAMS[team], pick = (id * 2654435761) >>> 0; // scatters -1, -2, -3... well apart
  const outfit = useMemo(() => ({ id, color: color as Outfit['color'], look: {}, hair: HAIR_STYLES[pick % HAIR_STYLES.length]!, skin: SKIN_TONES[(pick >>> 8) % SKIN_TONES.length]! }), [id, color, pick]);
  const label = useMemo(() => makeLabel(name, { bg: 'rgba(8,14,28,0.92)', fg: color }), [name, color]);
  useEffect(() => () => label.texture.dispose(), [label]);
  return body && (
    <Student outfit={outfit} body={body}>
      <sprite position={[0, 2.2, 0]} scale={[0.36 * label.aspect, 0.36, 1]}><spriteMaterial key={label.texture.uuid} map={label.texture} toneMapped={false} depthWrite={false} /></sprite>
    </Student>
  );
}
const Bots = () => useStore((s) => s.futsal.slots).filter((s) => s.id < 0).map((s) => <Bot key={s.id} {...s} />);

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
