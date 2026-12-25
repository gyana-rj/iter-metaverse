import { NEIGHBOURS } from '@iter/shared';
import { useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { LAMP_GLOW } from './facades.ts';
import { box, merge, tint, toShape, wallFrames, onWall } from './geo.ts';
import { canvasTexture, random } from './labels.ts';
import { around } from './treeLine.ts';

const FLOOR = 3, BAY = 3.2;
const PAINTS = ['#d9cdb6', '#c9b79a', '#cfd3d2', '#d8b48c', '#b9c4bd', '#d9c3bb', '#e2ddd0'];

/** One bay of wall with a window. The left half of the picture is plain wall, the right half has the window; the glow picture lights the panes. */
function wall(glow: boolean) {
  return canvasTexture(128, 64, (c) => {
    c.fillStyle = glow ? '#000' : '#fff';
    c.fillRect(0, 0, 128, 64);
    if (!glow) { c.fillStyle = '#c9c4ba'; c.fillRect(0, 60, 128, 4); c.fillStyle = '#e9e5dc'; c.fillRect(80, 16, 32, 30); }
    c.fillStyle = glow ? '#ffb765' : '#46525c';
    c.fillRect(83, 19, 26, 24);
    c.fillStyle = glow ? '#000' : '#e9e5dc';
    c.fillRect(95, 19, 2, 24);
  });
}

/** Every house in one mesh: walls bay by bay, a flat roof with a stair hut, no names. */
function houses() {
  const rnd = random(47), parts: THREE.BufferGeometry[] = [];
  const plain = (g: THREE.BufferGeometry, color: string) => { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.2, 0.5); parts.push(tint(g, color)); };
  for (const { polygon, levels } of NEIGHBOURS) {
    const paint = PAINTS[Math.floor(rnd() * PAINTS.length)]!, h = levels * FLOOR + 0.6;
    for (const f of wallFrames({ polygon } as Parameters<typeof wallFrames>[0])) {
      const bays = Math.max(1, Math.round(f.len / BAY));
      for (let i = 0; i < bays; i++) for (let y = 0; y < levels; y++) {
        const g = new THREE.PlaneGeometry(f.len / bays, FLOOR).translate(((i + 0.5) / bays - 0.5) * f.len, (y + 0.5) * FLOOR, 0), uv = g.getAttribute('uv'), half = f.len > 2.4 && rnd() < 0.7 ? 0.5 : 0;
        for (let k = 0; k < uv.count; k++) uv.setX(k, half + 0.01 + uv.getX(k) * 0.48);
        parts.push(tint(onWall(g, f), paint));
      }
      plain(onWall(new THREE.PlaneGeometry(f.len, 0.6).translate(0, h - 0.3, 0), f), paint);
    }
    plain(new THREE.ShapeGeometry(toShape(polygon)).rotateX(-Math.PI / 2).translate(0, h - 0.05, 0), '#a39c90');
    const x = polygon.reduce((s, p) => s + p[0], 0) / polygon.length, z = polygon.reduce((s, p) => s + p[1], 0) / polygon.length;
    if (rnd() < 0.7) plain(box(2.2, 2.1, 2.4, x, h + 1, z, rnd()), paint);
    if (rnd() < 0.5) plain(new THREE.CylinderGeometry(0.55, 0.55, 1.2, 8).translate(x + 1.8, h + 0.6, z + 1), '#23272b');
  }
  return merge(parts);
}

/** A long row of treetops against clear sky. */
function treetops() {
  const t = canvasTexture(1024, 128, (c) => {
    const rnd = random(61);
    for (const [low, tone] of [[52, 92], [70, 74], [92, 58]] as const) for (let i = 0; i < 46; i++) {
      const x = (i / 46) * 1024 + rnd() * 20, r = 20 + rnd() * 22, y = low + rnd() * 16;
      for (let k = 0; k < 26; k++) {
        const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r, up = 1 - (Math.sin(a) * d) / r, s = tone * (0.75 + 0.3 * up * rnd());
        c.fillStyle = `rgb(${Math.round(s * 0.82)},${Math.round(s * 1.12)},${Math.round(s * 0.5)})`;
        for (const wrap of [-1024, 0, 1024]) { c.beginPath(); c.arc(x + Math.cos(a) * d + wrap, y + Math.sin(a) * d * 0.8, 4 + rnd() * 6, 0, 7); c.fill(); }
      }
      c.fillRect(x - r * 0.8, y, r * 1.6, 128 - y);
    }
  });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Upright band of treetops round the campus, `out` metres beyond the wall. It leaves room for the houses in front of it. */
function band(out: number, height: number, far: number) {
  const line = around(out, 12);
  const pos: number[] = [], uv: number[] = [], nor: number[] = [];
  line.forEach((a, i) => {
    const b = line[(i + 1) % line.length]!;
    if (NEIGHBOURS.some(({ polygon: [n] }) => Math.hypot(n![0] - a[0], n![1] - a[1]) < far)) return;
    const u = (k: number) => (k * 12) / (height * 8);
    pos.push(a[0], 0, a[1], b[0], 0, b[1], b[0], height, b[1], a[0], 0, a[1], b[0], height, b[1], a[0], height, a[1]);
    uv.push(u(i), 0, u(i + 1), 0, u(i + 1), 1, u(i), 0, u(i + 1), 1, u(i), 1);
    for (let k = 0; k < 6; k++) nor.push(0, 1, 0);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** What lies beyond the wall, so the horizon is never empty. Fog does the rest. */
export function Outside() {
  const evening = useStore((s) => s.evening);
  const g = useMemo(() => ({ houses: houses(), wall: wall(false), glow: wall(true), trees: merge([band(48, 9, 60), band(230, 24, 0)]), tops: treetops() }), []);
  return (
    <>
      <mesh geometry={g.houses}><meshStandardMaterial vertexColors map={g.wall} emissiveMap={g.glow} emissive="#ffffff" emissiveIntensity={evening ? LAMP_GLOW * 0.3 : 0} roughness={0.95} /></mesh>
      <mesh geometry={g.trees}><meshStandardMaterial map={g.tops} alphaTest={0.5} roughness={1} side={THREE.DoubleSide} /></mesh>
    </>
  );
}
