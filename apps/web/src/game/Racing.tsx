import { COURSE, GHOST_STEP, START, type GhostPoint } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { current } from '../laps.ts';
import { angleDelta, me } from '../net.ts';
import { bodyParts, paint } from '../players/Avatar.tsx';
import { get } from '../store.ts';
import { Sign } from '../world/Buildings.tsx';
import { box, merge, tint } from '../world/geo.ts';
import { scooterGeometry } from '../world/scooter.ts';

/** Glowing arches over the next two gates. */
function Gates() {
  const refs = [useRef<THREE.Mesh>(null), useRef<THREE.Mesh>(null)];
  const arch = useMemo(() => merge([new THREE.TorusGeometry(3.6, 0.16, 6, 28, Math.PI), box(0.32, 0.5, 0.32, -3.6, 0.25), box(0.32, 0.5, 0.32, 3.6, 0.25)]), []);
  useFrame(({ clock }) => {
    const { lap, riding } = get(), near = Math.hypot(START.x - me.x, START.z - me.z) < 60;
    refs.forEach((r, i) => {
      const g = lap ? COURSE[lap.next + i] : riding && near ? [START, COURSE[0]!][i] : undefined, m = r.current!;
      m.visible = !!g;
      if (!g) return;
      m.position.set(g.x, 0.05, g.z);
      m.rotation.y = g.yaw;
      m.scale.setScalar(i ? 1 : 1 + Math.sin(clock.elapsedTime * 5) * 0.03);
    });
  });
  return refs.map((ref, i) => <mesh key={i} ref={ref} geometry={arch}><meshBasicMaterial color={i ? '#7fb8ff' : '#ffd23f'} transparent opacity={i ? 0.45 : 0.95} toneMapped={false} /></mesh>);
}

/** A seated rider and scooter in one see-through mesh. */
function ghostRider() {
  const p = bodyParts('#bfe3ff', 0), out = [scooterGeometry('#bfe3ff'), p.torso.translate(0, 0.08, -0.3)];
  for (const s of [-1, 1]) out.push(p.arm.clone().rotateX(-1.2).translate(s * 0.3, 1.44, -0.3), p.leg.clone().rotateX(-0.95).translate(s * 0.12, 0.88, -0.3));
  p.arm.dispose();
  p.leg.dispose();
  return merge(out);
}
/** Which ghost to chase: your own best or the course record, falling back to whichever exists. */
function chosenGhost(): GhostPoint[] | undefined {
  const { ghost, best, record } = get();
  return ghost === 'record' ? (record ?? best)?.ghost : (best ?? record)?.ghost;
}

function Ghost() {
  const ref = useRef<THREE.Mesh>(null), geometry = useMemo(ghostRider, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    const m = ref.current!, { lap } = get(), path = lap && chosenGhost();
    m.visible = false;
    if (!lap) return;
    const at = (performance.now() - lap.startedAt) / 1000 / GHOST_STEP;
    // Record our own path on the same clock.
    if (at >= current.ghost.length) current.ghost.push([Math.round(me.x * 100) / 100, Math.round(me.z * 100) / 100, Math.round(me.yaw * 100) / 100]);
    const a = path?.[Math.floor(at)], b = path?.[Math.floor(at) + 1];
    if (!a || !b) return;
    const k = at % 1;
    m.visible = true;
    m.position.set(a[0] + (b[0] - a[0]) * k, 0.02, a[1] + (b[1] - a[1]) * k);
    m.rotation.y = a[2] + angleDelta(a[2], b[2]) * k;
  });
  return <mesh ref={ref} geometry={geometry} visible={false}><meshStandardMaterial vertexColors transparent opacity={0.42} depthWrite={false} emissive="#5fb4ff" emissiveIntensity={0.35} /></mesh>;
}

/** The start line: chequered strip, a scooter to borrow, and a sign. */
function StartLine() {
  const g = useMemo(() => merge([
    ...Array.from({ length: 16 }, (_, i) => tint(box(0.5, 0.02, 0.5, -1.75 + (i % 8) * 0.5, 0.09, Math.floor(i / 8) * 0.5), (i + Math.floor(i / 8)) % 2 ? '#14161a' : '#f6f6f2')),
    ...[-3, 3].map((x) => tint(box(0.14, 5, 0.14, x, 2.5, 0), '#2c7a35')),
    scooterGeometry().rotateY(0.5).translate(3.9, 0, 0.6),
  ]), []);
  const c = Math.cos(START.yaw), s = Math.sin(START.yaw);
  return (
    <>
      <mesh geometry={g} material={paint} position={[START.x, 0, START.z]} rotation-y={START.yaw} />
      <Sign text="LOOP TIME TRIAL" bg="#2c7a35" x={START.x - s * 0.1} y={4.6} z={START.z - c * 0.1} yaw={START.yaw + Math.PI} width={6.1} height={0.7} />
    </>
  );
}

export function Racing() {
  return <><StartLine /><Gates /><Ghost /></>;
}
