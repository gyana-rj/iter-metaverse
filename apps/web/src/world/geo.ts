import type { Building, Vec2 } from '@iter/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Shape in the XY plane that lands on (x, z) after `rotateX(-90deg)`. */
export const toShape = (poly: readonly Vec2[]) => new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));

export function flatPolygon(poly: readonly Vec2[], y: number) {
  return new THREE.ShapeGeometry(toShape(poly)).rotateX(-Math.PI / 2).translate(0, y, 0);
}

export function merge(parts: THREE.BufferGeometry[]) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = mergeGeometries(flat);
  if (!out) throw new Error('Geometries do not share the same attributes');
  parts.forEach((g) => g.dispose());
  return out;
}

export function box(w: number, h: number, d: number, x = 0, y = 0, z = 0, yaw = 0) {
  return new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y, z);
}

/** Bakes one colour into a geometry so parts with different colours can share a draw call. */
export function tint(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color), n = g.getAttribute('position').count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(data, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(data, 3));
}

/** Flat ribbon along a polyline with mitred corners. */
export function ribbon(pts: readonly Vec2[], width: number, y: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let along = 0;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!, b = pts[Math.min(pts.length - 1, i + 1)]!;
    const d1 = new THREE.Vector2(p[0] - a[0], p[1] - a[1]).normalize(), d2 = new THREE.Vector2(b[0] - p[0], b[1] - p[1]).normalize();
    const t = d1.clone().add(d2).normalize();
    const ref = d1.lengthSq() ? d1 : d2;
    const w = width / 2 / Math.max(0.5, Math.abs(t.dot(ref)));
    along += Math.hypot(p[0] - a[0], p[1] - a[1]);
    pos.push(p[0] + t.y * w, y, p[1] - t.x * w, p[0] - t.y * w, y, p[1] + t.x * w);
    uv.push(0, along / width, 1, along / width);
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

export function lineDistance(x: number, z: number, line: readonly Vec2[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

export function contains(poly: readonly Vec2[], x: number, z: number) {
  let hit = false;
  poly.forEach(([ax, az], i) => {
    const [bx, bz] = poly[(i + 1) % poly.length]!;
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) hit = !hit;
  });
  return hit;
}

/** A wall seen from outside: its middle, the way it faces (rotation about y), and its length. */
export interface Frame { x: number; z: number; yaw: number; len: number }

/** One frame per polygon edge, so details follow a building wherever an override puts it. */
export function wallFrames({ polygon }: Building): Frame[] {
  const area = polygon.reduce((sum, [x, z], i) => { const [bx, bz] = polygon[(i + 1) % polygon.length]!; return sum + x * bz - bx * z; }, 0);
  const s = area > 0 ? 1 : -1;
  return polygon.map(([ax, az], i) => {
    const [bx, bz] = polygon[(i + 1) % polygon.length]!;
    return { x: (ax + bx) / 2, z: (az + bz) / 2, yaw: Math.atan2(s * (bz - az), -s * (bx - ax)), len: Math.hypot(bx - ax, bz - az) };
  });
}

/** Moves a geometry built around a wall's middle (x along it, z out from it) into the world. */
export const onWall = <G extends THREE.BufferGeometry>(g: G, f: { x: number; z: number; yaw?: number }): G => g.rotateY(f.yaw ?? 0).translate(f.x, 0, f.z);

/** Box whose texture repeats every `tileW` x `tileH` metres on all four walls. */
export function tiledBox(w: number, h: number, d: number, x: number, y: number, z: number, tileW: number, tileH: number) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4), across = face < 2 ? d : w, up = face === 2 || face === 3 ? d : h;
    uv.setXY(i, uv.getX(i) * (across / tileW), uv.getY(i) * (up / tileH));
  }
  return g.translate(x, y, z);
}

/** Upright panel facing +z, textured like `tiledBox`. */
export function tiledPlane(w: number, h: number, x: number, y: number, z: number, tileW: number, tileH: number) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tileW), uv.getY(i) * (h / tileH));
  return g.translate(x, y, z);
}
