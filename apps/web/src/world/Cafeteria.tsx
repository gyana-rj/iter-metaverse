import { BUILDINGS, CAFETERIA } from '@iter/shared';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { Sign } from './Buildings.tsx';
import { BUMP, FLOOR, LAMP_GLOW, glowMap, panelWall, stallWall, windowWall } from './facades.ts';
import { box, merge, onWall, tiledBox, tiledPlane, tint } from './geo.ts';

const CORRIDOR = 1.6; // depth of the open corridors on the upper floors
const TOWER = 4.6; // solid white ends either side of them
const STALLS = [{ awning: '#d82b24', sign: '#c8201b' }, { awning: '#f0b323', sign: '#d9571b' }];

const BLOCK = BUILDINGS.find((q) => q.kind === 'cafeteria')!;
const depth = () => {
  const { front } = CAFETERIA, sin = Math.sin(front.yaw), cos = Math.cos(front.yaw);
  return Math.max(...BLOCK.polygon.map(([x, z]) => -((x - front.x) * sin + (z - front.z) * cos)));
};
/** The wall behind the open corridors, a little in front of the shell so windows can be cut into it. */
export function cafeteriaRooms() {
  const { front } = CAFETERIA, out = 0.25 - CORRIDOR;
  return { x: front.x + Math.sin(front.yaw) * out, z: front.z + Math.cos(front.yaw) * out, yaw: front.yaw, len: front.len - TOWER * 2, levels: BLOCK.levels };
}
export function cafeteriaShell() {
  const { front, arcade, pier } = CAFETERIA, W = front.len, H = BLOCK.height, D = depth();
  const wall = (w: number, h: number, d: number, x: number, y: number, z: number) => tiledBox(w, h, d, x, y, z, 12.8, 14.4);
  return onWall(merge([
    wall(W, FLOOR, D - arcade, 0, FLOOR / 2, -(D + arcade) / 2),
    ...[-1, 1].flatMap((s) => [
      wall(pier, FLOOR, arcade, s * (W - pier) / 2, FLOOR / 2, -arcade / 2),
      wall(TOWER, H - FLOOR, CORRIDOR, s * (W - TOWER) / 2, (H + FLOOR) / 2, -CORRIDOR / 2),
    ]),
    wall(W, H - FLOOR, D - CORRIDOR, 0, (H + FLOOR) / 2, -(D + CORRIDOR) / 2),
  ]), front);
}

/** Built around the middle of the front wall: x along it, z out towards the plaza. */
function build(kit: boolean) {
  const { front, arcade, pier, counters, tables, columns } = CAFETERIA, W = front.len;
  const b = BLOCK, H = b.height, D = depth();
  const sin = Math.sin(front.yaw), cos = Math.cos(front.yaw);
  const middle = W - TOWER * 2, open = W - pier * 2;
    const parts: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [];
  const add = (color: string, w: number, h: number, d: number, x: number, y: number, z: number) => parts.push(tint(box(w, h, d, x, y, z), color));

  for (let f = 1; f <= b.levels; f++) {
    const y = f * FLOOR;
    add('#f4f5f6', middle, 0.3, CORRIDOR + 0.35, 0, y - 0.15, 0.175 - CORRIDOR / 2); // slab over the floor below
    if (f === b.levels) break;
    add('#eceff2', middle, 0.9, 0.16, 0, y + 0.45, 0.02);
    add('#5e6e7d', middle, 0.07, 0.07, 0, y + 1.12, 0.02);
    for (let i = 0; i <= 5; i++) add('#dfe3e8', 0.45, FLOOR, 0.45, (i / 5 - 0.5) * (middle - 0.5), y + FLOOR / 2, -0.1);
    lit.push(box(middle - 2, 0.06, 0.18, 0, y + FLOOR - 0.33, -0.8));
  }
  // Thin ledge fins stepping across the blank flanks and back.
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) add('#f4f5f6', 0.9, 0.22, 4, s * (W / 2 + 0.3), 5 + i * 3.6, -D * (i % 2 ? 0.7 : 0.35));
    add('#f4f5f6', 5, 0.22, 0.9, -10 + i * 6.5, 5 + i * 3.6, -D - 0.3);
  }
  // Grooved corner pilasters.
  for (const s of [-1, 1]) for (let y = 4; y < H; y += 0.6) add('#d5dae0', 0.9, 0.12, 0.1, s * (middle / 2 + 0.6), y, 0.04);
  for (const [w, d, x, z] of [[W + 0.3, 0.35, 0, 0], [W + 0.3, 0.35, 0, -D], [0.35, D, -W / 2, -D / 2], [0.35, D, W / 2, -D / 2]] as const) add('#dce0e4', w, 0.8, d, x, H + 0.3, z);
  for (const x of [-9, -6, 7]) parts.push(tint(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 12).translate(x, H + 0.8, -D * 0.6), '#f4f5f6'));

  // Arcade: ceiling lights, glass doors, and a counter with an awning per stall.
  for (const x of [-11, -5, 0, 5, 11]) lit.push(box(1.6, 0.06, 0.3, x, FLOOR - 0.33, -arcade / 2));
  add('#c9ced3', open, 0.06, arcade, 0, 0.03, -arcade / 2);
  add('#f4f5f6', 5, 0.18, 0.2, 0, 2.75, 0.08 - arcade);
  for (const x of [-2.45, 0, 2.45]) add('#f4f5f6', 0.14, 2.7, 0.2, x, 1.35, 0.08 - arcade);
  const shelves: THREE.BufferGeometry[] = [];
  counters.forEach((c, i) => {
    const x = (c.x - front.x) * cos - (c.z - front.z) * sin, z = (c.x - front.x) * sin + (c.z - front.z) * cos;
    shelves.push(new THREE.PlaneGeometry(c.w + 1, 3.2).translate(x, 1.65, 0.03 - arcade));
    add('#5a3f37', c.w, c.h - 0.08, c.d, x, (c.h - 0.08) / 2, z);
    add('#e9ecee', c.w + 0.2, 0.08, c.d + 0.15, x, c.h - 0.04, z);
    for (let k = 0; k < 10; k++) {
      const g = box(c.w / 10, 0.06, 1.3).rotateX(0.32).translate(x + ((k + 0.5) / 10 - 0.5) * c.w, 2.5, z + 0.35);
      parts.push(tint(g, k % 2 ? '#f7f3ea' : STALLS[i % 2]!.awning));
    }
    for (const k of [-3, -2.2, 2.6]) add(k > 0 ? '#c8cdd2' : '#d82b24', 0.45, 0.4, 0.4, x + k, c.h + 0.2, z);
  });
  for (const c of columns) parts.push(tint(onWall(box(c.w, c.h, c.d, 0, c.h / 2, 0), { x: 0, z: 0 }).translate((c.x - front.x) * cos - (c.z - front.z) * sin, 0, (c.x - front.x) * sin + (c.z - front.z) * cos), '#eceff2'));
  for (const t of tables) {
    const x = (t.x - front.x) * cos - (t.z - front.z) * sin, z = (t.x - front.x) * sin + (t.z - front.z) * cos;
    add('#d1312b', 1.5, 0.07, 0.8, x, t.h - 0.03, z);
    add('#4b5058', 0.12, t.h - 0.06, 0.5, x, (t.h - 0.06) / 2, z);
    for (const s of [-1, 1]) {
      add('#e2d3b5', 1.5, 0.07, 0.32, x, 0.46, z + s * 0.68);
      for (const k of [-0.6, 0.6]) add('#4b5058', 0.07, 0.43, 0.28, x + k, 0.215, z + s * 0.68);
    }
  }
  return {
    shell: kit ? null : cafeteriaShell(),
    rooms: kit ? null : onWall(tiledPlane(middle, H - FLOOR, 0, (H + FLOOR) / 2, 0.03 - CORRIDOR, 12.8, 14.4), front),
    doors: onWall(new THREE.PlaneGeometry(4.9, 2.7).translate(0, 1.35, 0.03 - arcade), front),
    parts: onWall(merge(parts), front), lit: onWall(merge(lit), front), shelves: onWall(merge(shelves), front),
  };
}

export function CafeteriaBuilding({ kit = false }: { kit?: boolean }) {
  const evening = useStore((s) => s.evening);
  const g = useMemo(() => build(kit), [kit]);
  const tex = useMemo(() => ({ panel: panelWall(), rooms: windowWall('panel'), glow: glowMap(false), stall: stallWall() }), []);
  const { front, counters, arcade } = CAFETERIA, sin = Math.sin(front.yaw), cos = Math.cos(front.yaw);
  const sign = (out: number) => ({ x: front.x + sin * out, z: front.z + cos * out, yaw: front.yaw });
  return (
    <group>
      {g.shell && <mesh geometry={g.shell} castShadow receiveShadow><meshStandardMaterial {...tex.panel} bumpScale={BUMP} /></mesh>}
      {g.rooms && <mesh geometry={g.rooms} receiveShadow>
        <meshStandardMaterial {...tex.rooms} bumpScale={BUMP} emissiveMap={tex.glow} emissive="#ffffff" emissiveIntensity={evening ? 1 : 0} />
      </mesh>}
      <mesh geometry={g.parts} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.7} /></mesh>
      <mesh geometry={g.lit}><meshStandardMaterial color="#f7efe0" emissive="#ffc67a" emissiveIntensity={evening ? LAMP_GLOW : 0.4} /></mesh>
      <mesh geometry={g.doors}><meshStandardMaterial color="#7f95a6" emissive="#ffc67a" emissiveIntensity={evening ? 0.5 : 0} roughness={0.08} metalness={0.8} /></mesh>
      <mesh geometry={g.shelves}><meshStandardMaterial map={tex.stall} emissiveMap={tex.stall} emissive="#ffd9a0" emissiveIntensity={evening ? 0.9 : 0.35} roughness={0.9} /></mesh>
      <Sign text="ITER CAFETERIA" bg="#1a55a8" {...sign(0.24)} y={FLOOR + 0.75} width={15} height={1.9} />
      <Sign text="CAFETERIA" bg="#204b8e" {...sign(0.12 - arcade)} y={3.1} width={2.4} height={0.45} />
      {counters.map((c, i) => <Sign key={c.name} text={c.name} bg={STALLS[i % 2]!.sign} x={c.x + sin * 1.15} y={2.78} z={c.z + cos * 1.15} yaw={c.yaw!} width={6} height={0.75} />)}
    </group>
  );
}
