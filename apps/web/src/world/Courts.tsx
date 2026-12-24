import { AREAS, FENCES, GOAL, TEAMS, orient, type Area, type Oriented } from '@iter/shared';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { Sign } from './Buildings.tsx';
import { LAMP_GLOW, netting } from './facades.ts';
import { box, merge, onWall, tiledPlane, tint } from './geo.ts';
import { canvasTexture } from './labels.ts';

/** The painted surface. `k` is pixels per metre. */
function surface(kind: Area['kind'], o: Oriented) {
  const k = kind === 'cricket' ? 12 : 32, W = o.w * k, H = o.d * k;
  return canvasTexture(W, H, (c) => {
    c.strokeStyle = '#f4f6f7';
    c.lineWidth = k * 0.12;
    const circle = (x: number, y: number, r: number, from = 0, to = 7) => { c.beginPath(); c.arc(x * k, y * k, r * k, from, to); };
    if (kind === 'cricket') {
      c.fillStyle = 'rgba(203,181,152,0.9)';
      c.fillRect(0, 0, W, H);
      c.fillStyle = 'rgba(122,146,78,0.35)';
      c.beginPath();
      c.ellipse(W / 2, H / 2, W * 0.46, H * 0.45, 0, 0, 7);
      c.fill();
      c.stroke();
      c.fillStyle = '#dcc7a0';
      c.fillRect(W / 2 - 6 * k, H / 2 - 0.95 * k, 12 * k, 1.9 * k);
      c.lineWidth = k * 0.09;
      for (const s of [-5.3, 5.3]) { c.beginPath(); c.moveTo(W / 2 + s * k, H / 2 - k); c.lineTo(W / 2 + s * k, H / 2 + k); c.stroke(); }
      return;
    }
    const hoops = kind === 'basketball';
    if (hoops) {
      c.fillStyle = '#67ab90';
      c.fillRect(k * 0.6, k * 0.6, W - k * 1.2, H - k * 1.2);
      c.fillStyle = '#b9695f';
      circle(o.w / 2, o.d / 2, 1.5);
      c.fill();
    } else for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? '#4a8052' : '#3d6d46';
      c.fillRect((i * W) / 12, 0, W / 12 + 1, H);
    }
    c.strokeRect(k * 0.6, k * 0.6, W - k * 1.2, H - k * 1.2);
    c.beginPath();
    c.moveTo(W / 2, k * 0.6);
    c.lineTo(W / 2, H - k * 0.6);
    c.stroke();
    circle(o.w / 2, o.d / 2, hoops ? 1.5 : 2.2);
    c.stroke();
    for (const s of [0, 1]) {
      const x = s ? o.w - 0.6 : 0.6, dir = s ? -1 : 1;
      if (hoops) {
        c.fillStyle = '#b9695f';
        c.fillRect((s ? x - 4.4 : x) * k, (o.d / 2 - 1.8) * k, 4.4 * k, 3.6 * k);
        c.strokeRect((s ? x - 4.4 : x) * k, (o.d / 2 - 1.8) * k, 4.4 * k, 3.6 * k);
        circle(x + dir * 4.4, o.d / 2, 1.8, s ? Math.PI / 2 : -Math.PI / 2, s ? Math.PI * 1.5 : Math.PI / 2);
        c.stroke();
      }
      circle(x + (hoops ? dir * 0.9 : 0), o.d / 2, hoops ? Math.min(6, o.d / 2 - 1) : 4.5, s ? Math.PI / 2 : -Math.PI / 2, s ? Math.PI * 1.5 : Math.PI / 2);
      c.stroke();
    }
  });
}

const CAGE: Record<string, { height: number; post: string; net: string; gap: number }> = {
  futsal: { height: 7, post: '#7b848e', net: '#4d6a68', gap: 5 },
  basketball: { height: 3.6, post: '#3f6b53', net: '#3f6b53', gap: 3.5 },
  cricket: { height: 2.4, post: '#252a30', net: '#30363d', gap: 4 },
};

function build() {
  const frames: THREE.BufferGeometry[] = [], cage: THREE.BufferGeometry[] = [], nets: THREE.BufferGeometry[] = [], lamps: THREE.BufferGeometry[] = [];
  const pitches = AREAS.filter((a) => a.kind !== 'garden').map((a) => ({ kind: a.kind, o: orient(a) }));
  for (const { kind, runs } of FENCES) {
    const { height, post, net, gap } = CAGE[kind]!;
    for (const [[ax, az], [bx, bz]] of runs) {
      const len = Math.hypot(bx - ax, bz - az), f = { x: (ax + bx) / 2, z: (az + bz) / 2, yaw: -Math.atan2(bz - az, bx - ax) };
      const put = (color: string, w: number, h: number, d: number, s: number, y: number, to = kind === 'futsal' ? cage : frames) => to.push(tint(onWall(box(w, h, d, s, y, 0), f), color));
      nets.push(tint(onWall(tiledPlane(len, height, 0, height / 2, 0, 1, 1), f), net));
      for (const y of kind === 'futsal' ? [height, 4.2] : [height]) put(post, len, 0.09, 0.09, 0, y);
      if (kind === 'futsal') {
        put('#8f9396', len, 0.7, 0.3, 0, 0.35, frames);
        put('#2c5a9c', len, 0.22, 0.26, 0, 0.85, frames);
      }
      const n = Math.max(1, Math.round(len / gap));
      for (let i = 0; i <= n; i++) {
        const s = (i / n - 0.5) * len;
        put(post, 0.12, height, 0.12, s, height / 2);
        if (kind === 'futsal') put('#2c5a9c', 0.26, 1.8, 0.26, s, 1.6);
      }
    }
  }
  const mast = (o: Oriented, x: number, z: number, h: number, color: string) => {
    frames.push(tint(onWall(box(0.16, h, 0.16, x, h / 2, z), o), color), tint(onWall(box(1.5, 0.12, 0.12, x, h, z), o), color));
    for (const s of [-0.45, 0.45]) {
      frames.push(tint(onWall(box(0.7, 0.5, 0.2, x + s, h + 0.3, z), o), '#232930'));
      lamps.push(onWall(box(0.6, 0.4, 0.06, x + s, h + 0.3, z - Math.sign(z) * 0.12), o));
    }
  };
  for (const { kind, o } of pitches) {
    const add = (color: string, g: THREE.BufferGeometry) => frames.push(tint(onWall(g, o), color));
    if (kind === 'cricket') {
      for (const s of [-1, 1]) for (const k of [-0.12, 0, 0.12]) add('#e8d29a', box(0.04, 0.72, 0.04, s * 5.6, 0.36, k));
      add('#1f8a5b', box(0.12, 2.2, 7, -o.w / 2 + 0.4, 1.1, 0)); // sight screen
      continue;
    }
    for (const s of [-1, 1]) {
      const x = (s * o.w) / 2;
      if (kind === 'basketball') {
        // White gooseneck pole, backboard, rim.
        add('#eef0f2', box(0.18, 3, 0.18, x + s * 0.5, 1.5, 0));
        add('#eef0f2', box(1.5, 0.16, 0.16).rotateZ(-s * 0.55).translate(x - s * 0.1, 3.35, 0));
        add('#f7f8f9', box(0.08, 1.1, 1.8, x - s * 0.75, 3.35, 0));
        add('#d23a2a', box(0.1, 0.5, 0.65, x - s * 0.77, 3.2, 0));
        add('#e0532a', new THREE.TorusGeometry(0.25, 0.03, 6, 14).rotateX(Math.PI / 2).translate(x - s * 1.08, 3, 0));
      } else for (const g of [box(0.12, 2, 0.12, x - s * 0.7, 1, -1.6), box(0.12, 2, 0.12, x - s * 0.7, 1, 1.6), box(0.12, 0.12, 3.3, x - s * 0.7, 2, 0)]) add('#f5f3ee', g);
      for (const z of [-1, 1]) mast(o, x * 0.55, z * (o.d / 2 + 0.75), kind === 'futsal' ? 7.4 : 8, '#8b9298');
    }
    // Each goal mouth is painted in the colour of the team that defends it.
    if (kind === 'futsal') TEAMS.forEach((t, i) => add(t.color, box(0.5, 0.02, GOAL.width, (i ? 1 : -1) * (GOAL.line + 0.3), 0.08)));
    if (kind === 'futsal') for (const k of [-0.5, 0, 0.5]) {
      // Open steel bows across the cage; there is no roof.
      const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(k * o.w, 7, -o.d / 2 - 0.9), new THREE.Vector3(k * o.w, 11.5, 0), new THREE.Vector3(k * o.w, 7, o.d / 2 + 0.9));
      add('#7b848e', new THREE.TubeGeometry(arc, 14, 0.1, 5));
    }
  }
  return { pitches: pitches.map((p) => ({ ...p, map: surface(p.kind, p.o) })), frames: merge(frames), cage: merge(cage), nets: merge(nets), lamps: merge(lamps), net: netting() };
}

export function Courts() {
  const evening = useStore((s) => s.evening), playing = useStore((s) => s.onPitch);
  const g = useMemo(build, []);
  const futsal = g.pitches.find((p) => p.kind === 'futsal')?.o;
  return (
    <group>
      {g.pitches.map(({ kind, o, map }) => (
        <mesh key={kind} position={[o.x, 0.06, o.z]} rotation={[-Math.PI / 2, 0, o.yaw]} receiveShadow>
          <planeGeometry args={[o.w, o.d]} />
          <meshStandardMaterial map={map} transparent={kind === 'cricket'} depthWrite={kind !== 'cricket'} roughness={1} />
        </mesh>
      ))}
      <mesh geometry={g.frames} castShadow><meshStandardMaterial vertexColors roughness={0.7} /></mesh>
      {/* The camera is often outside the cage, so its posts and netting step aside while you play. The low boards stay. */}
      <mesh geometry={g.cage} visible={!playing} castShadow><meshStandardMaterial vertexColors roughness={0.7} /></mesh>
      <mesh geometry={g.nets} visible={!playing}><meshStandardMaterial map={g.net} vertexColors transparent depthWrite={false} side={THREE.DoubleSide} roughness={1} /></mesh>
      <mesh geometry={g.lamps}><meshStandardMaterial color="#eef4ff" emissive="#dfeaff" emissiveIntensity={evening ? LAMP_GLOW : 0.1} /></mesh>
      {futsal && <Sign text="FUTSAL  5 VERSUS 5" bg="#1a55a8" x={futsal.x - Math.sin(futsal.yaw) * (futsal.d / 2 + 1.2) + Math.cos(futsal.yaw) * 6} y={3} z={futsal.z - Math.cos(futsal.yaw) * (futsal.d / 2 + 1.2) - Math.sin(futsal.yaw) * 6} yaw={futsal.yaw + Math.PI} width={4} height={0.8} />}
    </group>
  );
}
