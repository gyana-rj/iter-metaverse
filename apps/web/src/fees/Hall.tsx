import { HALL, LANES, fromHall, toHall } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { Sign } from '../world/Buildings.tsx';
import { Loaded } from '../world/HeroGate.tsx';
import { HallPeople } from './People.tsx';

const URL = `${import.meta.env.BASE_URL}models/hall.glb`;
/** How far from the door the room can still be made out through it. */
const SEEN = 34;
const FANS = [[-3.6, 4.4], [3, 4.4], [6.4, 4.4]] as const;
const door = { u: (HALL.door.u0 + HALL.door.u1) / 2, w: HALL.door.u1 - HALL.door.u0 };

function Room() {
  const { nodes } = useGLTF(URL, false, false) as unknown as { nodes: Record<string, THREE.Mesh> }; // no Draco or Meshopt: drei would fetch the decoder from a CDN
  // The light is in the colours already, so the room looks the same by day and in the evening.
  const m = useMemo(() => ({
    room: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(1.15, 1.13, 1.08) }),
    bright: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.6, 2.6, 2.5) }),
    glass: new THREE.MeshBasicMaterial({ color: '#cfe6ea', transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }),
  }), []);
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m]);
  const fans = useRef<(THREE.Mesh | null)[]>([]);
  useFrame((_, dt) => fans.current.forEach((f, i) => { if (f) f.rotation.y += Math.min(dt, 0.1) * (5.5 + i * 0.7); }));
  return (
    <>
      <mesh geometry={nodes.hall!.geometry} material={m.room} castShadow />
      <mesh geometry={nodes.bright!.geometry} material={m.bright} />
      <mesh geometry={nodes.glass!.geometry} material={m.glass} renderOrder={2} />
      {FANS.map(([u, v], i) => <mesh key={u} ref={(f) => { fans.current[i] = f; }} geometry={nodes.fan!.geometry} material={m.room} position={[u, HALL.ceiling, -v]} />)}
    </>
  );
}

/** What each counter's display shows. */
function Tokens() {
  const token = useStore((s) => s.fees.token);
  return LANES.map((u, i) => (
    <group key={u} position={[u, 0, -HALL.counter + 0.005]}>
      <Sign text={`FEE COUNTER ${i + 1}`} bg="#1c2440" x={0} y={3.03} z={0} yaw={0} width={2} height={0.3} />
      <Sign text={`TOKEN ${String(token[i] ?? 0).padStart(3, '0')}`} bg="#3a0d0a" x={0} y={2.63} z={0} yaw={0} width={2} height={0.34} />
    </group>
  ));
}

/** The fee hall in A-Block. Drawn from close by, in front of the door or inside; from further away the doorway is only dark. */
export function FeeHall() {
  const room = useRef<THREE.Group>(null), dark = useRef<THREE.Mesh>(null), shown = useRef(false);
  useFrame(({ camera }) => {
    const { u, v } = toHall(camera.position.x, camera.position.z);
    shown.current = v < HALL.v1 && v > -SEEN && Math.hypot(u - door.u, v) < SEEN && (v < 0.3 || (u > HALL.u0 - 0.5 && u < HALL.u1 + 0.5));
    room.current!.visible = shown.current;
    dark.current!.visible = !shown.current;
  }, -0.4);
  const sign = fromHall(door.u, -0.09);
  return (
    <>
      <group position={[HALL.x, 0, HALL.z]} rotation-y={HALL.yaw}>
        <mesh ref={dark} position={[door.u, HALL.door.h / 2, -0.25]}><planeGeometry args={[door.w, HALL.door.h]} /><meshStandardMaterial color="#3a2b22" roughness={0.9} /></mesh>
        <group ref={room} visible={false} name="fee-hall">
          <Loaded plain={null}><Room /></Loaded>
          <Tokens />
          <Sign text="FEE SLIPS" bg="#1c2440" x={HALL.u0 + 0.035} y={1.7} z={-4.8} yaw={Math.PI / 2} width={1.5} height={0.42} />
          <Sign text="NOTICE BOARD" bg="#6d4526" x={-4.7} y={2.62} z={-HALL.counter + 0.03} yaw={0} width={1.7} height={0.26} />
          <Sign text="ACCOUNTS OFFICE" bg="#1c2440" x={-1.7} y={2.36} z={-HALL.counter + 0.03} yaw={0} width={1.4} height={0.22} />
        </group>
      </group>
      <Sign text="FEE COUNTER" bg="#b4291f" x={sign.x} y={3.1} z={sign.z} yaw={HALL.yaw} width={2.3} height={0.44} />
      <group name="fee-people"><Loaded plain={null}><HallPeople shown={shown} /></Loaded></group>
    </>
  );
}
