import { BUILDINGS, PILLARS, STEPS, type Building, type Vec2 } from '@iter/shared';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { Sign } from './Buildings.tsx';
import { BUMP, FLOOR, curtainWall } from './facades.ts';
import { box, contains, merge, onWall, tiledPlane, tint, toShape, wallFrames, type Frame } from './geo.ts';

/** Everything lands in one of four merged meshes, so all the landmarks together cost four draw calls plus their signs. */
type Layer = 'solid' | 'glass' | 'lit';
interface Board { text: string; bg: string; x: number; y: number; z: number; yaw: number; width: number; height: number }
const CLEAR = 'rgba(0,0,0,0)';

function build() {
  const layers: Record<Layer, THREE.BufferGeometry[]> = { solid: [], glass: [], lit: [] };
  const boards: Board[] = [];
  const on = (f: Frame) => ({
    /** Box `w` along the wall, `h` high, `d` deep; centred on side/y/out. */
    box: (color: string, w: number, h: number, d: number, side: number, y: number, out: number, layer: Layer = 'solid') =>
      layers[layer].push(tint(onWall(box(w, h, d, side, y, out), f), color)),
    glass: (color: string, w: number, h: number, side: number, y: number, out: number) =>
      layers.glass.push(tint(onWall(tiledPlane(w, h, side, y, out, 4.8, 9.6), f), color)),
    lit: (color: string, w: number, h: number, side: number, y: number, out: number) =>
      layers.lit.push(tint(onWall(new THREE.PlaneGeometry(w, h).translate(side, y, out), f), color)),
    /** Slab whose plan is a polygon of [along the wall, out from it]. */
    slab: (color: string, plan: Vec2[], y: number, h: number) =>
      layers.solid.push(tint(onWall(new THREE.ExtrudeGeometry(toShape(plan), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0), f), color)),
    sign: (text: string, bg: string, side: number, y: number, out: number, width: number, height: number) => {
      const s = Math.sin(f.yaw), c = Math.cos(f.yaw);
      boards.push({ text, bg, x: f.x + c * side + s * out, y, z: f.z - s * side + c * out, yaw: f.yaw, width, height });
    },
  });
  /** Runs `draw` with the building's walls. An override with fewer corners falls back to its main facade. */
  const detail = (label: string, draw: (wall: (edge: number) => ReturnType<typeof on>, front: Frame, b: Building) => void) => {
    const b = BUILDINGS.find((q) => q.label === label);
    if (!b) return;
    const walls = wallFrames(b), front: Frame = { ...b.sign, len: b.sign.width };
    draw((edge) => on(edge === b.front ? front : walls[edge] ?? front), front, b);
  };

  for (const p of PILLARS) layers.solid.push(tint(new THREE.CylinderGeometry(p.w / 2, p.w / 2, p.h, 12).translate(p.x, p.h / 2, p.z), '#f0ede6'));

  detail('ADMIN BLOCK', (wall, front) => {
    const f = on(front);
    // Curved maroon canopy over the drop-off.
    const curve: Vec2[] = Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return [-4.7 * Math.cos(a), 1.4 + 1.7 * Math.sin(a)]; });
    f.slab('#7f4648', [[-4.7, 0], ...curve, [4.7, 0]], 5.6, 1.1);
    f.slab('#ece8df', [[-4.6, 0], ...curve.map(([x, z]): Vec2 => [x * 0.98, z - 0.06]), [4.6, 0]], 5.5, 0.12);
    f.box('#c5cbd1', 7, 0.06, 0.06, 0, 7.5, 1.5);
    f.box('#c5cbd1', 7, 0.06, 0.06, 0, 7.15, 1.5);
    f.sign('ADMINISTRATIVE BLOCK', CLEAR, 0, 6.15, 3.14, 7.6, 1);
    f.box('#9dbcd6', 5.2, 5.4, 0.12, 0, 2.7, 0.02);
    f.lit('#2f353d', 4.2, 3.1, 0, 1.6, 0.1);
    f.box('#2f353d', 5, 0.12, 1.2, 0, 0.06, 0.6);
    f.sign('B  ADMINISTRATIVE BLOCK', '#1d5fb8', 0, 4.2, 0.12, 3, 0.6);
    // Tall paired glazing with a white spandrel between.
    for (const [edge, sides] of [[4, [-3.4, 3.4]], [3, [-7, 0, 7]], [8, [0]]] as const) for (const s of sides) {
      const w = wall(edge);
      w.box('#f3f1ec', 5, 7, 0.24, s, 3.7, 0.05);
      for (const k of [-1.65, 1.65]) w.glass('#4d6f96', 1.3, 6.4, s + k, 3.7, 0.2);
      for (const k of [-0.35, 0.35]) w.glass('#4d6f96', 0.35, 0.7, s + k, 5.6, 0.2);
      w.glass('#4d6f96', 1.7, 1.5, s, 1.7, 0.2);
    }
  });

  detail('BANSURI GURU AUDITORIUM', (wall, front, b) => {
    const f = on(front), H = b.height, south = wall(10);
    f.box('#eef0ee', 13.4, FLOOR, 0.2, 2, FLOOR / 2, 0.05);
    f.box('#566880', 4.2, H + 1.4, 0.9, -6.6, (H + 1.4) / 2, 0.2);
    for (let k = 0; k < 4; k++) f.glass('#a9c0d4', 0.9, 1.1, -6.2, 2.2 + k * FLOOR, 0.67);
    f.glass('#2fb4ea', 4.2, 8.6, -1.9, 8.7, 0.12);
    // Dark vertical fins hung in front of the upper floors.
    const louvers = (w: ReturnType<typeof on>, from: number, to: number) => {
      const y = (H + FLOOR + 0.6) / 2, h = H - FLOOR;
      w.box('#2b333d', to - from, h, 0.5, (from + to) / 2, y, 0.3);
      for (let s = from; s <= to; s += 0.36) w.box('#66727f', 0.09, h + 0.3, 0.45, s, y, 0.75);
      for (const k of [0.25, 0.75]) w.box('#2f3640', to - from, 0.12, 0.12, (from + to) / 2, FLOOR + h * k, 1);
    };
    louvers(f, 1, front.len / 2);
    louvers(south, -4.3, 4.3);
    south.box('#eef0ee', 8.6, FLOOR, 0.2, 0, FLOOR / 2, 0.05);
    south.glass('#8fa6b5', 2.6, 2.2, 1.4, 1.8, 0.2);
    f.lit('#39444f', 3.6, 2.6, 0, 1.4, 0.18);
    f.glass('#a9c0d4', 2.4, 1.8, 5.6, 1.9, 0.18);
    f.sign('BANSURI GURU AUDITORIUM', '#455464', 0, 3.2, 0.22, 7, 0.6);
  });

  detail('DATA SCIENCE', (wall, front, b) => {
    const f = on(front), H = b.height;
    f.box('#f6f6f2', front.len, 2.4, 0.5, 0, H - 1.3, 0.2);
    f.glass('#4fb3ad', front.len - 1.2, 1.7, 0, H - 1.3, 0.47);
    f.box('#aeb6bd', front.len + 0.4, 0.5, 0.8, 0, H - 0.1, 0.25);
    f.lit('#39444f', 2.6, 2.5, 0, 1.3, 0.08);
    for (const s of [-4.2, 4.2]) f.glass('#c9d6dd', 2.6, 1.9, s, 1.7, 0.08);
    f.sign('CENTRE FOR DATA SCIENCE', '#1c62b5', 0, 3.25, 0.3, 5, 0.6);
    // Drive-through canopy towards the Auditorium.
    const side = wall(3);
    side.box('#e4dfd2', 5.4, 0.55, 3.6, 0, 3.65, 1.8);
    side.lit('#39444f', 1.8, 2.4, 0, 1.25, 0.06);
  });

  detail('C-BLOCK', (_wall, front) => {
    const f = on(front), LAVENDER = '#8c8db4';
    f.box(LAVENDER, 19.4, 1.1, 4.4, 0, 4.4, 2.2);
    f.box(LAVENDER, 22, 0.95, 0.6, 0, 9.4, 3.9);
    for (const s of [-10.7, 10.7]) f.box(LAVENDER, 0.6, 0.95, 4, s, 9.4, 1.9);
    f.sign('ACADEMIC BLOCK', CLEAR, 0, 4.42, 4.44, 9, 0.95);
    f.box('#22262b', 4.6, 3.6, 0.4, 0, 1.8, 0.1);
    f.lit('#10151b', 3.4, 2.8, 0, 1.4, 0.32);
    for (const s of [-4.1, 4.1]) f.glass('#3f8fc4', 3.4, 3.2, s, 1.75, 0.12);
    f.sign('COMPUTER SCIENCE & ENGINEERING', '#1e4d92', 0, 3.2, 0.34, 4, 0.4);
    for (const s of [-6, 0, 6]) f.lit('#e9e4d6', 1.4, 0.1, s, 3.86, 4.42);
  });

  detail('S-BLOCK', (_wall, _front, b) => {
    // Open parking on the ground floor: dark bays between plain piers, all the way round.
    for (const frame of wallFrames(b)) {
      const f = on(frame), n = Math.max(1, Math.floor((frame.len - 1) / 5.2)), step = frame.len / n;
      f.box('#e4e0ce', frame.len, FLOOR, 0.12, 0, FLOOR / 2, 0.02);
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5 - n / 2) * step, ramp = i === n - 1;
        f.box('#23262b', step - 1.1, ramp ? 2.7 : 1.7, 0.06, s, ramp ? 1.35 : 2, 0.08);
        f.lit('#4a4a46', step - 1.6, 0.12, s, 2.6, 0.13);
      }
      f.box('#4a5c6c', frame.len, 0.5, 0.06, 0, 0.25, 0.09);
      f.box('#d9b53b', frame.len, 0.1, 0.07, 0, 0.55, 0.09);
      f.box('#7d8a96', frame.len, 0.16, 0.45, 0, FLOOR + 0.12, 0.25);
      for (let s = -frame.len / 2 + 1.5; s < frame.len / 2 - 1; s += 1.7) f.box('#f1f3f4', 0.95, 0.65, 0.4, s, FLOOR + 0.55, 0.28);
      for (let i = 1; i < n; i += 2) f.box('#7d8a96', 0.16, b.height - FLOOR, 0.16, (i - n / 2) * step, (b.height + FLOOR) / 2, 0.1);
    }
    on(_front).sign('S-BLOCK  SPORTS COMPLEX', '#1a55a8', -6, 3.15, 0.2, 7, 0.65);
  });

  detail('CENTRAL LIBRARY', (wall, front, b) => {
    const f = on(front), H = b.height, S = 3; // the portal is centred on the steps
    f.box('#6e747c', 8.4, 10.4, 0.1, S, 5.2, 0.02);
    f.glass('#a9cbd8', 6.8, 8.4, S, 5.3, 0.1);
    f.lit('#7fa3b2', 3.4, 2.6, S, 2.5, 0.14);
    for (const k of [-1.7, 0, 1.7]) f.box('#c8cdd2', 0.1, 8.4, 0.12, S + k, 5.3, 0.16);
    for (const s of [S - 4.75, S + 4.75]) f.box('#f1f2f4', 1.1, H + 0.6, 0.9, s, (H + 0.6) / 2, 0.3);
    f.box('#e4e5e8', 10.6, 0.9, 1, S, 10.8, 0.4);
    f.sign('CENTRAL LIBRARY', '#1b5ca8', S, 4.2, 0.26, 4.4, 0.75);
    // Rear mirror wall on its royal-blue base.
    const rear = wall(2);
    rear.box('#1146a8', 15, 0.6, 0.35, 0, 0.3, 0.12);
    rear.glass('#1f6a96', 14.6, 7.2, 0, 4.2, 0.14);
    rear.box('#14263a', 15, 0.2, 0.2, 0, 7.9, 0.1);
    // Blue glass lift tower in the courtyard.
    const yard = wall(5);
    yard.box('#e8e9ec', 4.2, H + 1.6, 1.2, 0, (H + 1.6) / 2, 0.5);
    yard.box('#1e70b8', 3.8, H + 0.6, 0.12, 0, (H + 0.6) / 2, 1.12);
    yard.glass('#4d9cc4', 3.3, H, 0, H / 2 + 0.2, 1.2);
    for (let k = 1; k < 5; k++) for (const s of [-4, 4]) {
      yard.box('#eef0f2', 3, 0.7, 1, s, k * FLOOR + 0.35, 0.4);
      yard.box('#ffffff', 3, 0.06, 0.06, s, k * FLOOR + 0.95, 0.88);
    }
  });

  detail('E-BLOCK', (wall, front, b) => {
    const f = on(front), rear = wall(2), H = b.height, SLATE = '#8d94ad', RAIL = '#262b33';
    for (const w of [f, rear]) for (const s of [-22.6, -9, 3, 23.4]) w.box(SLATE, 1.6, H + 0.8, 0.5, s, (H + 0.8) / 2, 0.1);
    for (const e of [1, 3]) wall(e).box(SLATE, 5, H + 0.8, 0.4, 0, (H + 0.8) / 2, 0.1);
    // E-Gallery: a lit ground-floor colonnade above tiled steps.
    f.lit('#8f8a68', 17.6, 3, 13.5, 2.75, 0.06);
    f.box('#e8dfc6', 18.4, 0.5, 0.7, 13.5, 4.45, 0.3);
    for (let k = 0; k < 5; k++) f.box('#e8dfc6', 0.6, 3.1, 0.6, 13.5 + (k - 2) * 4.3, 2.75, 0.35);
    for (const y of [1.6, 1.85, 2.1]) for (const k of [-6.45, 6.45]) f.box('#bfc5cc', 3.6, 0.05, 0.05, 13.5 + k, y, 0.4);
    f.sign('E-GALLERY', '#8f3848', 13.5, 4.45, 0.68, 4, 0.5);
    f.sign('E-BLOCK', '#1661b8', -3, 4.7, 0.36, 5, 1.2);
    // Cantilevered white balconies stacked by the entrance corner.
    for (let k = 1; k < b.levels; k++) {
      const y = k * FLOOR + 1.4;
      f.box('#f0f2f5', 5, 1, 1.7, 19.6, y, 0.85);
      f.box('#2e3138', 4.4, 1.7, 0.1, 19.6, y + 1.35, 0.06);
      for (const r of [0.75, 1]) f.box(RAIL, 5, 0.06, 0.06, 19.6, y + r, 1.65);
    }
    // Rear bay facing OYO Garden: fins over glass under a teal canopy.
    rear.box('#d9dce3', 13, H - 4, 0.8, -15.8, (H - 4) / 2, 0.3);
    rear.glass('#4d7d96', 11.6, 6.6, -15.8, 9, 0.72);
    for (let s = -21.4; s <= -10.2; s += 0.8) rear.box('#c3c9d6', 0.14, 6.8, 0.5, s, 9, 0.95);
    rear.box('#1b78a8', 14, 0.35, 4, -15.8, H + 1.9, 0.9);
    for (const s of [-21.8, -9.8]) rear.box(SLATE, 0.5, 6, 0.5, s, H - 1.2, 0.5);
    for (let k = 1; k < b.levels; k++) rear.box('#f0f2f5', 18, 0.2, 0.8, 13.2, k * FLOOR, 0.35);

    // Skybridge straight out from the front, for as long as it takes to reach S-Block.
    const to = BUILDINGS.find((q) => q.label === 'S-BLOCK'), SIDE = 1, sin = Math.sin(front.yaw), cos = Math.cos(front.yaw);
    const hits = (out: number) => {
      return !!to && contains(to.polygon, front.x + cos * SIDE + sin * out, front.z - sin * SIDE + cos * out);
    };
    let L = 1;
    while (L < 25 && !hits(L)) L += 0.25;
    if (L >= 25) return; // an override moved one of them too far away
    L += 0.6;
    const y = 2 * FLOOR;
    f.box('#e7e4db', 3.2, 0.4, L, SIDE, y - 0.2, L / 2);
    for (let o = 0.8; o < L - 0.4; o += 0.9) f.box('#874b4e', 0.9, 0.02, 0.35, SIDE, y + 0.012, o);
    for (const s of [-1.5, 1.5]) {
      f.box('#efece4', 0.22, 0.8, L, SIDE + s, y + 0.4, L / 2);
      for (const r of [1.05, 1.3]) f.box(RAIL, 0.07, 0.07, L, SIDE + s, y + r, L / 2);
      for (let o = 0.5; o < L; o += 1.8) f.box(RAIL, 0.08, 0.55, 0.08, SIDE + s, y + 1.05, o);
    }
    f.box('#1c2026', 2.4, 2.4, 0.1, SIDE, y + 1.2, 0.06);
  });

  // Walkable steps: stone at the Library, ochre and terracotta tiles at the E-Gallery.
  for (const s of STEPS) {
    const f = on({ x: s.x, z: s.z, yaw: s.yaw ?? 0, len: s.w }), gallery = s.kind === 'gallery';
    f.box(gallery ? '#cfc09a' : '#9c9b99', s.w, s.h, s.d, 0, s.h / 2, 0);
    if (gallery) for (let i = 0; i < 24; i++) f.box((i + Math.round(s.h * 10)) % 2 ? '#b88844' : '#a8643c', s.w / 24, 0.34, 0.03, ((i + 0.5) / 24 - 0.5) * s.w, s.h - 0.2, s.d / 2);
    else f.box('#b4b3b0', s.w, 0.06, 0.08, 0, s.h - 0.03, s.d / 2);
  }
  return { solid: merge(layers.solid), glass: merge(layers.glass), lit: merge(layers.lit), boards };
}

export function LandmarkDetails() {
  const evening = useStore((s) => s.evening);
  const g = useMemo(build, []);
  const curtain = useMemo(curtainWall, []);
  return (
    <group>
      <mesh geometry={g.solid} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.85} /></mesh>
      <mesh geometry={g.glass}>
        <meshStandardMaterial vertexColors {...curtain} bumpScale={BUMP} emissiveMap={curtain.map} emissive="#5fa8d8" emissiveIntensity={evening ? 0.3 : 0} />
      </mesh>
      <mesh geometry={g.lit}><meshStandardMaterial vertexColors emissive="#ffc27a" emissiveIntensity={evening ? 0.75 : 0.02} roughness={0.5} /></mesh>
      {g.boards.map((b) => <Sign key={b.text} {...b} />)}
    </group>
  );
}
