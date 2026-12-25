import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLOOR } from './facades.ts';
import { OPENING, type Part, type Placed } from './kitPlan.ts';

type Drawn = Placed & { color: string; glass: string; glow: number };
/** One flat shape of a part seen from afar: middle x, bottom y, distance out, size, colour. `h` 0 lies flat, `w` deep. */
type Quad = [x: number, y: number, out: number, w: number, h: number, color: 'wall' | 'pane' | string, deep?: number];

const SHADE = '#5d564d', TRIM = '#e6e1d5', RAIL = '#6a6d72';
const pane = (w: number, h: number): Quad[] => [[0, 0, -0.06, w, h, 'pane']];
const slab: Quad[] = [[0, -0.16, 0.8, 3, 0.18, TRIM], [0, 0, 0.4, 3, 0, TRIM, 0.8]];
export const SHAPES: Partial<Record<Part, Quad[]>> = {
  window: pane(OPENING.window.w, OPENING.window.h), punched: pane(OPENING.punched.w, OPENING.punched.h), grid: pane(OPENING.grid.w, OPENING.grid.h), vent: pane(OPENING.vent.w, OPENING.vent.h),
  tall: [[0, -0.15, 0.1, 1.1, 2.2, '#f0f2f5'], [0, 0, 0.12, 0.8, 1.9, 'pane']],
  door: [[0, 0, -0.06, 2.4, 2.7, '#6a4436']],
  corridor: [[0, 0, -0.1, 2.7, 2.85, SHADE], [0.45, 0.9, -0.06, 1.3, 1.5, 'pane']],
  sunshade: [[0, 0, 0.5, 2.3, 0.1, TRIM], [0, 0.1, 0.25, 2.3, 0, TRIM, 0.5]],
  glazing: [[0, 0, 0.02, 1.6, FLOOR, 'pane']], fin: [[0, 0, 0.4, 0.14, FLOOR, TRIM]],
  balcony: [[0, 0, 0.78, 3, 0.75, 'wall'], [0, 1, 0.78, 3, 0.06, RAIL], ...slab],
  balcony_jali: [[0, 0, 0.78, 3, 1.15, 'wall'], ...slab], balcony_box: [[0, 0.05, 0.62, 2.8, 0.9, 'wall'], [-1.44, 0, 0.75, 0.13, FLOOR, TRIM], [1.44, 0, 0.75, 0.13, FLOOR, TRIM], ...slab],
  balcony_bars: [[0, 1, 0.76, 3, 0.06, RAIL], [-1.5, 0, 0.8, 0.22, FLOOR, TRIM], ...slab], balcony_tubes: [[0, -0.2, 0.8, 3, 0.42, TRIM], [0, 1, 0.76, 3, 0.05, '#eceef0'], ...slab.slice(1)],
  stair: [[0, 0, 0.05, 3.2, FLOOR - 0.2, 'pane'], [0, 0, 0.08, 0.12, FLOOR, TRIM]], stair_jali: [[0, 0, 0.05, 3.2, FLOOR - 0.25, '#8d7a6c']],
  stair_slit: [[-0.6, 0, 0.05, 0.66, FLOOR, 'pane'], [0.85, 1.6, 0.05, 0.8, 0.8, 'pane']], stair_fins: [[0, 0, 0.05, 3.3, FLOOR, 'wall'], ...[-1.4, -0.7, 0, 0.7, 1.4].map((x): Quad => [x, 0, 0.3, 0.12, FLOOR, SHADE])],
  parapet: [[0, 0, 0.09, 2, 0.14, TRIM]], parapet_rail: [[0, 0, 0.09, 2, 0.08, TRIM], [0, 0.6, 0, 2, 0.05, RAIL]], parapet_jali: [[0, 0, 0.09, 2, 0.56, TRIM]], parapet_deep: [[0, 0, 0.55, 2, 0.18, TRIM], [0, 0, 0.27, 2, 0, SHADE, 0.55]],
};

/** Colours in the format of the kit models, which a batch must share. */
const paintAttribute = (values: number[]) => new THREE.BufferAttribute(new Uint16Array(values.map((v) => Math.round(v * 65535))), 4, true);

/** All the parts of a stretch of wall as a few flat shapes, for buildings far away. See the shader in KitBlocks.tsx for the alpha. */
export function sketch(parts: readonly Drawn[]) {
  const color = new THREE.Color(), quads = parts.flatMap((p) => (SHAPES[p.part] ?? []).map(([x, y, out, w, h, paint, deep]) => {
    const g = new THREE.PlaneGeometry(w * p.wide, h ? h * (p.high ?? 1) : deep).rotateX(h ? 0 : -Math.PI / 2);
    g.translate(p.side + x * p.wide, p.y + (y + h / 2) * (p.high ?? 1), p.out + out);
    const tinted = p.glass !== '#ffffff';
    color.set(paint === 'wall' ? p.color : paint === 'pane' ? '#4a5966' : paint);
    if (paint === 'pane' && tinted) color.multiply(new THREE.Color(p.glass)).multiplyScalar(1.5);
    for (const c of ['r', 'g', 'b'] as const) color[c] = Math.min(1, color[c]);
    const alpha = paint !== 'pane' ? 0 : p.glow ? 0.75 : 0.5;
    g.setAttribute('color', paintAttribute([0, 1, 2, 3].flatMap(() => [color.r, color.g, color.b, alpha])));
    return g;
  }));
  // A stretch may hold nothing that shows from afar; the batch still needs a shape for it.
  const all = quads.length ? mergeGeometries(quads) : new THREE.PlaneGeometry(0, 0).setAttribute('color', paintAttribute(new Array(16).fill(0)));
  return all.deleteAttribute('uv'); // the kit models have none
}
