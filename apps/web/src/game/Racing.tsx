import { COURSE, COURSE_NAME, GHOST_STEP, ROADS, ROUTE, SKIN_TONES, START, type GhostPoint } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { current } from '../laps.ts';
import { angleDelta, me } from '../net.ts';
import { bodyParts, paint } from '../players/Avatar.tsx';
import { type Kit, type Outfit, dress, scooterModel, useKit } from '../players/model.ts';
import { RIDE } from '../players/pose.ts';
import { Rig, freeze } from '../players/rig.ts';
import { get } from '../store.ts';
import { box, merge, tint } from '../world/geo.ts';
import { Loaded } from '../world/HeroGate.tsx';
import { makeLabel } from '../world/labels.ts';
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
function plainRider() {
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

function modelRider(kit: Kit) {
  const rig = new Rig(kit), blue = '#bfe3ff';
  const outfit: Outfit = { id: 0, color: blue as Outfit['color'], hair: 'short', skin: SKIN_TONES[0], look: {} };
  rig.pose(RIDE, true, 0, 0, false);
  const rider = dress(kit, outfit, false), out = [freeze(rig, rider), freeze(rig, scooterModel(kit, blue))];
  rider.dispose();
  return merge(out);
}
const ModelGhost = () => { const kit = useKit(); return <Ghost make={() => modelRider(kit)} />; };

function Ghost({ make }: { make: () => THREE.BufferGeometry }) {
  const ref = useRef<THREE.Mesh>(null), geometry = useMemo(make, []);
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

const ROAD_WIDTH = ROADS.find((r) => r.points.some(([x, z]) => x === ROUTE[0]![0] && z === ROUTE[0]![1]))!.width;
const LABEL_RANGE = 15;

/** The start line: a painted chequer across the road, a low marker on each side, and the name when you are close. */
function StartLine() {
  const name = useRef<THREE.Sprite>(null), label = useMemo(() => makeLabel(COURSE_NAME, { border: 'rgba(242,177,52,0.9)' }), []);
  const g = useMemo(() => {
    const cols = 8, tile = ROAD_WIDTH / cols;
    // Just above the road surface, so it reads as paint.
    const square = (i: number, row: number) => new THREE.PlaneGeometry(tile, tile).rotateX(-Math.PI / 2).translate((i - (cols - 1) / 2) * tile, 0.06, (row - 0.5) * tile);
    return merge([
      ...[0, 1].flatMap((row) => Array.from({ length: cols }, (_, i) => tint(square(i, row), (i + row) % 2 ? '#14161a' : '#f6f6f2'))),
      ...[-1, 1].flatMap((s) => {
        const x = s * (ROAD_WIDTH / 2 + 0.7);
        return [tint(box(0.3, 0.9, 0.3, x, 0.45, 0), '#2c7a35'), tint(box(0.32, 0.18, 0.32, x, 0.62, 0), '#f6f6f2'), tint(box(0.36, 0.08, 0.36, x, 0.94, 0), '#f2b134')];
      }),
    ]);
  }, []);
  useFrame(() => { name.current!.visible = Math.hypot(START.x - me.x, START.z - me.z) < LABEL_RANGE; });
  return (
    <>
      <mesh geometry={g} material={paint} position={[START.x, 0, START.z]} rotation-y={START.yaw} />
      <sprite ref={name} visible={false} position={[START.x, 3.6, START.z]} scale={[0.6 * label.aspect, 0.6, 1]}><spriteMaterial map={label.texture} toneMapped={false} depthWrite={false} /></sprite>
    </>
  );
}

export function Racing() {
  const plain = <Ghost make={plainRider} />;
  return <><StartLine /><Gates /><Loaded plain={plain}><ModelGhost /></Loaded></>;
}
