import { BUILDINGS, type Building } from '@iter/shared';
import { Suspense, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { designOf } from './designs.ts';
import { BAY, BUMP, FLOOR, LOOKS, TILE, balconyWall, concrete, glowMap, windowWall } from './facades.ts';
import { box, merge, onWall, tint, toShape, wallFrames, type Frame } from './geo.ts';
import { ModelBoundary } from './HeroGate.tsx';
import { KitBlocks } from './KitBlocks.tsx';
import { CafeteriaBuilding } from './Cafeteria.tsx';
import { LandmarkDetails } from './LandmarkDetails.tsx';
import { makeLabel, relief, surface } from './labels.ts';

/** These get their entrance, sign and glazing from LandmarkDetails.tsx. */
export const DETAILED = new Set(['ADMIN BLOCK', 'BANSURI GURU AUDITORIUM', 'DATA SCIENCE', 'C-BLOCK', 'S-BLOCK', 'CENTRAL LIBRARY', 'E-BLOCK']);
const SHOWN = BUILDINGS.filter((b) => b.kind !== 'cafeteria'); // see Cafeteria.tsx

/** The tall stair-tower glazing from the campus blocks: white grid over dark glass. */
function glazing(glass: string, frame: string, cols: number, rows: number) {
  return surface(256, 512, (c, r) => {
    c.fillStyle = frame;
    c.fillRect(0, 0, 256, 512);
    r.fillStyle = relief(0.9, 0.7);
    r.fillRect(0, 0, 256, 512);
    const w = 256 / cols, h = 512 / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      c.fillStyle = glass;
      c.fillRect(i * w + 5, j * h + 5, w - 10, h - 10);
      r.fillStyle = relief(0.3, 0.08, 0.85);
      r.fillRect(i * w + 5, j * h + 5, w - 10, h - 10);
      c.fillStyle = 'rgba(200,225,245,0.18)';
      c.fillRect(i * w + 5, j * h + 5, w - 10, (h - 10) * (0.25 + ((i * 3 + j * 5) % 4) * 0.12));
    }
  });
}

function extrude(b: Building) {
  const wallUv: THREE.UVGenerator = {
    generateTopUV: (_g, v, a, bb, c) => [a, bb, c].map((i) => new THREE.Vector2(v[i * 3]! / 6, v[i * 3 + 1]! / 6)),
    generateSideWallUV: (_g, v, a, bb, c) => {
      const len = Math.hypot(v[bb * 3]! - v[a * 3]!, v[bb * 3 + 1]! - v[a * 3 + 1]!);
      // Whole window bays only; walls too short for one stay plain.
      const u = len < 2 ? 0.02 : Math.max(1, Math.round(len / BAY)) / TILE;
      const top = v[c * 3 + 2]! / FLOOR / TILE;
      return [new THREE.Vector2(0, 0), new THREE.Vector2(u, 0), new THREE.Vector2(u, top), new THREE.Vector2(0, top)];
    },
  };
  const g = new THREE.ExtrudeGeometry(toShape(b.polygon), { depth: b.height, bevelEnabled: false, UVGenerator: wallUv }).rotateX(-Math.PI / 2);
  // Extrude emits group 0 = caps, group 1 = walls; split them so each material gets one merged mesh.
  const [caps, walls] = g.groups.map(({ start, count }) => {
    const part = new THREE.BufferGeometry();
    for (const n of ['position', 'normal', 'uv']) {
      const a = g.getAttribute(n);
      part.setAttribute(n, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
    }
    return part;
  });
  return { caps: caps!, walls: walls! };
}

/** The room at the top of the stairs, centred on a building's first box. */
export const stairhead = ({ boxes: [first] }: Building) => ({ w: Math.min(5, (first![2] - first![0]) * 0.4), h: 2.6, d: Math.min(4, (first![3] - first![1]) * 0.4) });
/** The stair towers beside the entrance. They stand taller than the roof. */
export function piers(b: Building) {
  const { kind, levels, height, sign } = b, { towers } = designOf(b), hostel = kind === 'hostel' || kind === 'ladies';
  if (b.front !== undefined || towers === 'none' || levels <= 2 || sign.width <= (hostel ? 10 : 13)) return [];
  const proud = hostel ? 0.35 : 0, nx = Math.sin(sign.yaw), nz = Math.cos(sign.yaw);
  return (towers === 'one' ? [1] : [-1, 1]).map((s) => {
    const side = s * sign.width * 0.34;
    return { side, proud, x: sign.x + nz * side + nx * 0.1, z: sign.z - nx * side + nz * 0.1, w: Math.min(4.4, sign.width * 0.2) + 1, h: height + 1.6, d: 0.6 + proud * 2 };
  });
}

function build(list: readonly Building[]) {
  const walls: Record<string, { style: Building['style']; balcony: boolean; parts: THREE.BufferGeometry[] }> = {}, roofs: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [], doors: THREE.BufferGeometry[] = [], grid: THREE.BufferGeometry[] = [];
  /** Real relief on every wall: sunshades over the windows, or balconies with a parapet, rail and posts. */
  const depth = (b: Building, e: Frame, balcony: boolean) => {
    const bays = Math.max(1, Math.round(e.len / BAY)), w = e.len / bays, look = LOOKS[b.style];
    const put = (color: string, bw: number, h: number, d: number, side: number, y: number, out: number) => trim.push(tint(onWall(box(bw, h, d, side, y, out), e), color));
    if (e.len < 2) return;
    if (balcony) {
      for (let f = 1; f < b.levels; f++) {
        const y = f * FLOOR;
        put(look.accent ?? look.wall, e.len + 1, 0.85, 0.1, 0, y + 0.5, 0.5);
        put('#4a4f57', e.len + 1, 0.06, 0.06, 0, y + 1.12, 0.5);
      }
      for (let i = 0; i <= bays; i++) put('#ece7dc', 0.24, b.height - FLOOR, 0.24, (i - bays / 2) * w, (b.height + FLOOR) / 2, 0.42);
      return;
    }
    // Detailed blocks bring their own glazing at street level, and these two all the way up.
    if (look.windows || b.label === 'DATA SCIENCE') return;
    const from = b.label === 'ADMIN BLOCK' ? 2 : DETAILED.has(b.label) ? 1 : 0;
    for (let f = from; f < b.levels; f++) for (let i = 0; i < bays; i++) {
      const side = (i + 0.5 - bays / 2) * w, y = f * FLOOR;
      put('#e4e0d6', w * 0.68, 0.09, 0.5, side, y + 3.02, 0.25);
      for (const s of [-1, 1]) put('#e4e0d6', 0.08, 2.1, 0.3, side + s * w * 0.31, y + 1.95, 0.15);
    }
  };
  for (const b of list) {
    const g = extrude(b), balcony = b.kind === 'hostel' || b.kind === 'ladies', { band, wall } = LOOKS[b.style];
    (walls[`${b.style}/${balcony}`] ??= { style: b.style, balcony, parts: [] }).parts.push(g.walls);
    roofs.push(g.caps);
    const ledges = balcony || ['beige', 'white', 'coolGrey'].includes(b.style);
    for (const e of wallFrames(b)) {
      if (e.len < 1) continue;
      trim.push(tint(box(e.len + 0.3, 0.7, 0.4, e.x, b.height + 0.2, e.z, e.yaw), band));
      depth(b, e, balcony);
      if (e.len > 4 && ledges) for (let f = 1; f < b.levels; f++) trim.push(tint(box(e.len, 0.16, balcony ? 1.1 : 0.5, e.x, f * FLOOR, e.z, e.yaw), '#f2efe8'));
    }
    // Rooftop stairhead and water tanks on the largest solid part of the footprint.
    const [x0, z0, x1, z1] = b.boxes[0]!;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, head = stairhead(b);
    trim.push(tint(box(head.w, head.h, head.d, cx, b.height + head.h / 2, cz), wall));
    for (const s of [-1, 1]) trim.push(tint(new THREE.CylinderGeometry(0.8, 0.8, 1.5, 10).translate(cx + s * (x1 - x0) * 0.32, b.height + 0.75, cz), balcony ? '#23262b' : '#e9e9e6'));
    if (DETAILED.has(b.label)) continue;
    const { sign } = b, nx = Math.sin(sign.yaw), nz = Math.cos(sign.yaw), tx = nz, tz = -nx;
    const at = (side: number, out: number) => [sign.x + tx * side + nx * out, sign.z + tz * side + nz * out] as const;
    const [dx, dz] = at(0, 0.05);
    doors.push(box(Math.min(3.2, sign.width * 0.6), 2.7, 0.3, dx, 1.35, dz, sign.yaw));
    const [ax, az] = at(0, 0.7);
    trim.push(tint(box(Math.min(4.4, sign.width * 0.8), 0.22, 1.5, ax, 2.95, az, sign.yaw), LOOKS[b.style].accent ?? '#f0ebdf'));
    for (const { side, x, z, w, h, d, proud } of piers(b)) {
      trim.push(tint(box(w, h, d, x, h / 2, z, sign.yaw), LOOKS[b.style].accent ?? '#f0ebdf'));
      const [gx, gz] = at(side, 0.43 + proud);
      grid.push(new THREE.PlaneGeometry(w - 1, b.height - 1.4).rotateY(sign.yaw).translate(gx, b.height / 2 + 0.4, gz));
    }
  }
  return {
    walls: Object.values(walls).map(({ style, balcony, parts }) => ({ style, balcony, geometry: merge(parts) })),
    roofs: merge(roofs), trim: merge(trim), doors: doors.length ? merge(doors) : null, grid: grid.length ? merge(grid) : null,
  };
}

export function Sign({ text, x, y, z, yaw, width, height, bg = '#16243b' }: { text: string; x: number; y: number; z: number; yaw: number; width: number; height: number; bg?: string }) {
  const label = useMemo(() => makeLabel(text, { bg, radius: 6, size: 88 }), [text, bg]);
  useEffect(() => () => label.texture.dispose(), [label]);
  const h = Math.min(height, width / label.aspect);
  return (
    <mesh position={[x, y, z]} rotation-y={yaw}>
      <planeGeometry args={[h * label.aspect, h]} />
      <meshBasicMaterial map={label.texture} transparent toneMapped={false} />
    </mesh>
  );
}

export function Buildings() {
  // The old painted look, until the Blender kit has loaded or if it cannot.
  const plain = <><Blocks list={SHOWN} /><CafeteriaBuilding /><LandmarkDetails /></>;
  return (
    <ModelBoundary fallback={plain}>
      <Suspense fallback={plain}><KitBlocks list={SHOWN} /><CafeteriaBuilding kit /><LandmarkDetails kit /></Suspense>
    </ModelBoundary>
  );
}

function Blocks({ list }: { list: readonly Building[] }) {
  const evening = useStore((s) => s.evening);
  const geo = useMemo(() => build(list), [list]);
  const tex = useMemo(() => ({
    walls: geo.walls.map((w) => (w.balcony ? balconyWall : windowWall)(w.style)),
    windows: glowMap(false), balconies: glowMap(true),
    roof: concrete('#b9b3a6'),
    grid: glazing('#5d6a78', '#f1ece1', 5, 12),
  }), [geo]);
  return (
    <group>
      {geo.walls.map((w, i) => (
        <mesh key={`${w.style}/${w.balcony}`} geometry={w.geometry} castShadow receiveShadow>
          <meshStandardMaterial {...tex.walls[i]!} bumpScale={BUMP} emissiveMap={w.balcony ? tex.balconies : tex.windows} emissive="#ffffff"
            emissiveIntensity={evening && (w.balcony || !LOOKS[w.style].windows) ? (w.balcony ? 4 : 0.95) : 0} />
        </mesh>
      ))}
      <mesh geometry={geo.roofs} receiveShadow><meshStandardMaterial {...tex.roof} bumpScale={BUMP} /></mesh>
      <mesh geometry={geo.trim} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.9} /></mesh>
      {geo.doors && <mesh geometry={geo.doors}><meshStandardMaterial color="#3a2b27" emissive="#ffb45e" emissiveIntensity={evening ? 0.55 : 0} roughness={0.6} /></mesh>}
      {geo.grid && <mesh geometry={geo.grid}><meshStandardMaterial {...tex.grid} bumpScale={BUMP} emissiveMap={tex.grid.map} emissive="#ffc477" emissiveIntensity={evening ? 0.35 : 0} /></mesh>}
      {list.filter((b) => !DETAILED.has(b.label)).map((b) => (
        <Sign key={b.id} text={b.kind === 'ladies' ? `LADIES HOSTEL ${b.label}` : b.label} bg={b.kind === 'ladies' ? '#8f2f55' : '#1a55a8'} yaw={b.sign.yaw}
          width={b.sign.width > 13 ? b.sign.width * 0.44 : b.sign.width * 0.85} height={1.5}
          x={b.sign.x + Math.sin(b.sign.yaw) * 0.65} y={4.7} z={b.sign.z + Math.cos(b.sign.yaw) * 0.65} />
      ))}
    </group>
  );
}
