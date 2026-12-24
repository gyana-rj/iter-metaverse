import { PROPS, START, type Prop } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { scooterModel, useKit } from '../players/model.ts';
import { gloss } from '../players/rig.ts';
import { useStore } from '../store.ts';
import { LAMP_GLOW } from './facades.ts';
import { box, merge, tint } from './geo.ts';
import { Loaded } from './HeroGate.tsx';
import { Instances } from './Instances.tsx';
import { canvasTexture, makeLabel } from './labels.ts';
import { scooterGeometry } from './scooter.ts';

// The first seven stand in the green EV bay; the rest are students' own.
const PAINT = [...Array<string>(7).fill('#ffffff'), ...Array.from({ length: PROPS.scooters.length - 7 }, (_, i) => ['#c23a34', '#4a5058', '#3f6fb8', '#f2f2f2', '#d9a531', '#6e7a80', '#2f7f77'][(i * 3) % 7]!)];

/** Built by assets/blender/bus.py. */
const BUS_URL = `${import.meta.env.BASE_URL}models/bus.glb`;

/** Yellow and blue college bus, 8 m long, facing +x. Shown until the model has loaded, or if it cannot. */
function bus() {
  const YELLOW = '#e0b52c', BLUE = '#1b4c9e', GLASS = '#26323d', parts: THREE.BufferGeometry[] = [];
  const add = (color: string, w: number, h: number, d: number, x: number, y: number, z = 0) => parts.push(tint(box(w, h, d, x, y, z), color));
  add(YELLOW, 8, 1.15, 2.2, 0, 1);
  add(YELLOW, 7.9, 1.1, 2.1, 0, 2.1);
  add('#f1efe6', 7.7, 0.16, 1.95, 0, 2.72);
  add(BLUE, 8.02, 0.22, 2.23, 0, 1.36);
  add('#2b2f34', 7.8, 0.2, 2.1, 0, 0.42);
  for (const z of [-1.06, 1.06]) for (let i = 0; i < 7; i++) add(GLASS, 0.86, 0.72, 0.03, -3.3 + i * 0.98, 2.08, z);
  add('#33404b', 0.8, 1.75, 0.03, 3.45, 1.55, -1.115); // passenger door, on the kerb side
  add(GLASS, 0.03, 0.95, 1.9, 3.96, 2.05);
  add(GLASS, 0.03, 0.6, 1.7, -3.96, 2.15);
  add(BLUE, 0.05, 0.24, 1.7, 3.97, 2.62);
  add('#c9ced2', 0.1, 0.16, 2.2, 4.02, 0.55);
  for (const z of [-0.8, 0.8]) {
    add('#fff6dc', 0.05, 0.2, 0.32, 4.01, 0.86, z);
    add('#b3261e', 0.05, 0.26, 0.2, -4.01, 0.95, z);
    add('#23272c', 0.1, 0.34, 0.16, 4.1, 2, z * 1.55);
  }
  for (const x of [-2.4, 2.6]) for (const z of [-0.98, 0.98]) {
    parts.push(tint(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 16).rotateX(Math.PI / 2).translate(x, 0.46, z), '#17191c'));
    parts.push(tint(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 10).rotateX(Math.PI / 2).translate(x, 0.46, z), '#b9bec3'));
  }
  return merge(parts);
}

// One more to borrow at the race start line, where Racing.tsx paints the chequer.
const LENT = new THREE.Vector3(3.9, 0, 0.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), START.yaw);
const PARKED: Prop[] = [...PROPS.scooters, [START.x + LENT.x, START.z + LENT.z, START.yaw + 0.5, 1]];
PAINT.push('#ffffff');

const PlainScooters = () => <Instances items={PARKED} geometry={useMemo(() => scooterGeometry(), [])} colors={PAINT}><meshStandardMaterial vertexColors roughness={0.35} /></Instances>;

const NEAR = 25, LOOK_EVERY = 15; // metres, and frames between checks
/** Every parked scooter in one draw call, each at the detail its distance needs. */
function ModelScooters() {
  const kit = useKit();
  const { mesh, parked } = useMemo(() => {
    const plain = (paint: string, far: boolean) => scooterModel(kit, paint, far).clone().deleteAttribute('skinIndex').deleteAttribute('skinWeight');
    const models = new Map([...new Set(PAINT)].map((c) => [c, [plain(c, false), plain(c, true)] as const])), all = [...models.values()].flat();
    const mesh = new THREE.BatchedMesh(PARKED.length, all.reduce((n, g) => n + g.getAttribute('position').count, 0), all.reduce((n, g) => n + g.index!.count, 0), gloss);
    const ids = new Map([...models].map(([c, gs]) => [c, gs.map((g) => mesh.addGeometry(g))])), o = new THREE.Object3D();
    const parked = PARKED.map(([x, z, yaw, scale], i) => {
      const [near, far] = ids.get(PAINT[i]!) as [number, number], id = mesh.addInstance(far);
      o.position.set(x, 0, z);
      o.rotation.y = yaw;
      o.scale.setScalar(scale);
      o.updateMatrix();
      mesh.setMatrixAt(id, o.matrix);
      return { id, x, z, near, far };
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.sortObjects = mesh.perObjectFrustumCulled = false; // either would upload the list again for every pass
    all.forEach((g) => g.dispose());
    return { mesh, parked };
  }, [kit]);
  useEffect(() => () => { mesh.dispose(); }, [mesh]);
  const frame = useRef(0);
  useFrame(({ camera }) => {
    if (frame.current++ % LOOK_EVERY) return;
    for (const p of parked) mesh.setGeometryIdAt(p.id, Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < NEAR ? p.near : p.far);
  });
  return <primitive object={mesh} />;
}

const PlainBuses = () => <Instances items={PROPS.buses} geometry={useMemo(bus, [])}><meshStandardMaterial vertexColors roughness={0.3} /></Instances>;
function ModelBuses() {
  const { nodes } = useGLTF(BUS_URL, false, false); // no Draco or Meshopt: drei would fetch the decoder from a CDN
  return <Instances items={PROPS.buses} geometry={(nodes.bus as THREE.Mesh).geometry}><meshStandardMaterial vertexColors roughness={0.3} /></Instances>;
}

export function Props() {
  const evening = useStore((s) => s.evening);
  const g = useMemo(() => ({
    // Concrete foot, tapered mast, curved arm and a cast housing; the bulb is separate so only it glows.
    pole: merge([
      new THREE.CylinderGeometry(0.2, 0.24, 0.24, 8).translate(0, 0.12, 0), new THREE.CylinderGeometry(0.12, 0.12, 0.7, 8).translate(0, 0.55, 0),
      new THREE.CylinderGeometry(0.05, 0.085, 4.5, 8).translate(0, 2.9, 0),
      new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 5.1, 0), new THREE.Vector3(0, 5.42, 0.15), new THREE.Vector3(0, 5.34, 0.95)), 8, 0.035, 6),
      new THREE.SphereGeometry(0.2, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.85, 0.6, 2).translate(0, 5.28, 1.1),
    ]),
    head: new THREE.SphereGeometry(0.15, 10, 6).scale(0.85, 0.4, 2).translate(0, 5.27, 1.1),
    busSign: merge([1, -1].map((k) => new THREE.PlaneGeometry(5, 0.42).rotateY(k > 0 ? 0 : Math.PI).translate(-0.4, 1.05, k * 1.112))),
    busText: makeLabel("SIKSHA 'O' ANUSANDHAN", { bg: 'rgba(0,0,0,0)', fg: '#ffffff', size: 48 }),
    pool: new THREE.CircleGeometry(5, 24).rotateX(-Math.PI / 2).translate(0, 0, 1.1),
    bench: merge([
      tint(box(1.8, 0.1, 0.5, 0, 0.48, 0), '#8a5a35'), tint(box(1.8, 0.45, 0.08, 0, 0.85, -0.24), '#8a5a35'),
      tint(box(0.1, 0.48, 0.45, -0.7, 0.24, 0), '#4b4b4b'), tint(box(0.1, 0.48, 0.45, 0.7, 0.24, 0), '#4b4b4b'),
    ]),
    bollard: merge([tint(new THREE.CylinderGeometry(0.12, 0.14, 0.8, 8).translate(0, 0.4, 0), '#f5f3ee'), tint(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 8).translate(0, 0.7, 0), '#1878d0')]),
    ringPole: new THREE.CylinderGeometry(0.05, 0.09, 4.2, 6).translate(0, 2.1, 0),
    ring: new THREE.TorusGeometry(0.42, 0.05, 6, 20).rotateX(Math.PI / 2).translate(0, 4.25, 0),
    ringPool: new THREE.CircleGeometry(4, 24).rotateX(-Math.PI / 2),
    glow: canvasTexture(128, 128, (c) => {
      const r = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,190,105,0.5)');
      r.addColorStop(0.5, 'rgba(255,170,80,0.16)');
      r.addColorStop(1, 'rgba(255,160,70,0)');
      c.fillStyle = r;
      c.fillRect(0, 0, 128, 128);
    }),
  }), []);
  return (
    <group>
      <Instances items={PROPS.lamps} geometry={g.pole} shadow={false}><meshStandardMaterial color="#9aa2a8" roughness={0.45} metalness={0.6} /></Instances>
      <Instances items={PROPS.lamps} geometry={g.head} shadow={false}><meshStandardMaterial color="#f3ead6" emissive="#ffb866" emissiveIntensity={evening ? LAMP_GLOW : 0} /></Instances>
      <Instances items={PROPS.benches} geometry={g.bench}><meshStandardMaterial vertexColors roughness={0.9} /></Instances>
      <Loaded plain={<PlainScooters />}><ModelScooters /></Loaded>
      <Loaded plain={<PlainBuses />}><ModelBuses /></Loaded>
      <Instances items={PROPS.buses} geometry={g.busSign} shadow={false}><meshStandardMaterial map={g.busText.texture} transparent roughness={0.5} depthWrite={false} /></Instances>
      <Instances items={PROPS.rings} geometry={g.ringPole} shadow={false}><meshStandardMaterial color="#3a4149" roughness={0.6} /></Instances>
      <Instances items={PROPS.rings} geometry={g.ring} shadow={false}><meshStandardMaterial color="#f3ead6" emissive="#ffc67a" emissiveIntensity={evening ? LAMP_GLOW : 0} /></Instances>
      <Instances items={PROPS.bollards} geometry={g.bollard} shadow={false}><meshStandardMaterial vertexColors roughness={0.8} /></Instances>
      <group visible={evening}>
        <Instances items={PROPS.lamps} geometry={g.pool} shadow={false} y={0.08}>
          <meshBasicMaterial map={g.glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </Instances>
        <Instances items={PROPS.rings} geometry={g.ringPool} shadow={false} y={0.08}>
          <meshBasicMaterial map={g.glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </Instances>
      </group>
    </group>
  );
}
