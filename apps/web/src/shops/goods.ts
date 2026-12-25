import type { ItemId } from '@iter/shared';
import * as THREE from 'three';
import { box, merge, tint } from '../world/geo.ts';

const WHITE = '#f6f3ea', INK = '#5b6472';
/** A pleated dumpling. */
function momo(x: number, z: number, turn: number, shade: string) {
  const g = new THREE.SphereGeometry(0.031, 14, 7), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), up = Math.max(0, y / 0.031), k = 1 + 0.16 * up * Math.sin(a * 7) - 0.3 * up * up;
    p.setXYZ(i, p.getX(i) * k, Math.max(-0.014, y * (y > 0 ? 1.05 : 0.6)), p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return tint(g.rotateY(turn).translate(x, 0.026, z), shade);
}
const SHADE = { steamed: '#f3e8cf', fried: '#c98838', spicy: '#d8562c' } as const;
function plate(kind: keyof typeof SHADE, left: number) {
  const parts = [tint(new THREE.CylinderGeometry(0.115, 0.085, 0.016, 18).translate(0, 0.004, 0), '#e9e6da'), tint(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 12).translate(0, 0.016, 0), '#b81f12')];
  for (let i = 0; i < left; i++) { const a = (i / 6) * Math.PI * 2; parts.push(momo(Math.cos(a) * 0.068, Math.sin(a) * 0.068, a * 1.7, SHADE[kind])); }
  return merge(parts);
}
function cup(left: number) {
  const parts = [tint(new THREE.CylinderGeometry(0.046, 0.034, 0.1, 14, 1, true).translate(0, 0.05, 0), '#e6eef0'), tint(new THREE.CylinderGeometry(0.041, 0.034, 0.012 + left * 0.012, 12).translate(0, 0.01 + left * 0.006, 0), '#b7dbe8')];
  for (let i = 0; i < left; i++) parts.push(tint(new THREE.BoxGeometry(0.03, 0.028, 0.03).rotateX(i * 1.3).rotateY(i * 2.1).translate(Math.cos(i * 2.4) * 0.018, 0.05 + i * 0.012, Math.sin(i * 2.4) * 0.018), i % 2 ? '#d6f0f8' : '#f2fbff'));
  return merge(parts);
}
type Mark = [x: number, y: number, w: number, h: number, shade: string];
/** A sheet or a book with the same marks on both sides, so it can be read from in front and from behind. Its middle is at the origin and it faces +z. */
function sheet(w: number, h: number, thick: number, shade: string, marks: Mark[], extra: THREE.BufferGeometry[] = []) {
  const face = (turn: number) => marks.map(([x, y, a, b, c]) => tint(new THREE.PlaneGeometry(a, b).translate(x, y, thick / 2 + 0.0012).rotateY(turn), c));
  return merge([tint(box(w, h, thick), shade), ...face(0), ...face(Math.PI), ...extra]);
}
const lines = (n: number, y: number, w: number, step = 0.028): Mark[] => Array.from({ length: n }, (_, i) => [(-0.01 * (i % 3)), y - i * step, w - 0.02 * (i % 3), 0.007, INK]);

const MAKE: Record<Exclude<ItemId, 'clip' | 'shades' | 'bindi' | 'block'>, (left: number) => THREE.BufferGeometry> = {
  cubes: cup,
  steamed: (n) => plate('steamed', n), fried: (n) => plate('fried', n), spicy: (n) => plate('spicy', n),
  'print-id': () => sheet(0.24, 0.155, 0.003, WHITE, [[0, 0.058, 0.24, 0.038, '#1a55a8'], [-0.072, -0.01, 0.062, 0.078, '#b9c2cf'], [-0.072, 0.008, 0.03, 0.03, '#8d5b3e'], [-0.072, -0.03, 0.05, 0.03, '#e4572e'], [0.04, 0.018, 0.1, 0.009, INK], [0.03, -0.002, 0.08, 0.009, INK], [0.035, -0.022, 0.09, 0.009, INK], [0, -0.064, 0.19, 0.008, '#8c2318']]),
  'print-fee': () => sheet(0.2, 0.28, 0.003, WHITE, [[0, 0.12, 0.2, 0.034, '#1a55a8'], ...lines(5, 0.075, 0.15), [0, -0.07, 0.16, 0.003, INK], [0.035, -0.095, 0.09, 0.034, '#b4291f'], [0.035, -0.095, 0.078, 0.022, WHITE], [0.035, -0.095, 0.05, 0.008, '#b4291f']]),
  'print-photo': () => sheet(0.28, 0.18, 0.003, WHITE, [[0, 0, 0.256, 0.156, '#17233f'], [0, -0.052, 0.256, 0.052, '#2c2a22'], [0, -0.03, 0.04, 0.05, '#ff8a2a'], [0, -0.036, 0.02, 0.03, '#ffd98a'], ...([[-0.09, '#e4572e'], [-0.05, '#2e86ab'], [0.05, '#f2b134'], [0.09, '#3a7d44']] as const).flatMap(([x, c]): Mark[] => [[x, -0.03, 0.026, 0.05, c], [x, 0.006, 0.016, 0.02, '#9c6340']])]),
  notes: () => sheet(0.19, 0.26, 0.022, '#f4f1e8', [[0.006, 0, 0.176, 0.26, '#3f9a5a'], [0.006, 0.05, 0.12, 0.055, WHITE], [0.006, 0.058, 0.09, 0.01, INK], [0.006, 0.038, 0.06, 0.007, INK]], Array.from({ length: 13 }, (_, i) => tint(new THREE.TorusGeometry(0.014, 0.0022, 5, 10).rotateX(Math.PI / 2).translate(-0.095, -0.114 + i * 0.019, 0), '#23262a'))),
  pen: () => merge([tint(new THREE.CylinderGeometry(0.007, 0.007, 0.13, 8), '#2f6fb5'), tint(new THREE.ConeGeometry(0.007, 0.02, 8).rotateX(Math.PI).translate(0, -0.075, 0), '#d9dcde'), tint(new THREE.CylinderGeometry(0.0085, 0.0085, 0.045, 8).translate(0, 0.05, 0), '#173a63'), tint(box(0.003, 0.04, 0.005, 0, 0.05, 0.011), '#d9dcde')]),
  notebook: () => sheet(0.16, 0.22, 0.02, '#f4f1e8', [[0, 0, 0.16, 0.22, '#c9463a'], [0, 0.045, 0.1, 0.045, WHITE], [0, 0.05, 0.07, 0.007, INK], [-0.066, 0, 0.012, 0.22, '#7d2320']]),
  file: () => sheet(0.24, 0.31, 0.016, '#8d6a2c', [[0, 0, 0.24, 0.31, '#d9a63a'], [0, 0.06, 0.13, 0.07, WHITE], [0, 0.068, 0.09, 0.008, INK], [0.105, 0, 0.01, 0.31, '#7a4a1e']]),
  poster: () => sheet(0.3, 0.42, 0.003, '#fff3c4', [[0, 0.15, 0.3, 0.12, '#d1261a'], [0, 0.15, 0.22, 0.03, '#ffd84a'], ...lines(4, 0.05, 0.2, 0.045), [0, -0.16, 0.12, 0.04, '#2e86ab']]),
};
const made = new Map<string, THREE.BufferGeometry>();
/** What an item looks like in the hand or on the counter, with `left` pieces. Made once and shared. */
export function goodsGeometry(item: ItemId, left = 0): THREE.BufferGeometry | undefined {
  if (!(item in MAKE)) return undefined;
  const key = `${item} ${left}`, g = made.get(key) ?? MAKE[item as keyof typeof MAKE](left);
  made.set(key, g);
  return g;
}
export const isFlat = (item: ItemId) => item === 'cubes' || item === 'steamed' || item === 'fried' || item === 'spicy';
export const isHot = (item?: ItemId) => item === 'steamed' || item === 'fried' || item === 'spicy';
export const goodsMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
