import { BUILDINGS, PILLARS, STEPS, type Building, type Vec2 } from '@iter/shared';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { Sign } from './Buildings.tsx';
import { BUMP, FLOOR, curtainGlow, curtainWall } from './facades.ts';
import { box, contains, merge, onWall, tiledPlane, tint, toShape, wallFrames, type Frame } from './geo.ts';
import { lightUvs } from './bakedLight.ts';
import { finish, plasterMaterial, type Finish } from './plaster.ts';

/** Everything lands in one of three merged meshes, so all the landmarks together cost three draw calls plus their signs. */
type Layer = 'solid' | 'glass' | 'lit';
interface Board { text: string; bg: string; x: number; y: number; z: number; yaw: number; width: number; height: number }
const CLEAR = 'rgba(0,0,0,0)';

/** A sheet that shows one clean pane of the curtain wall texture, for glass with real frames. A `lobby` pane is one with the light on in the evening. */
function clear(w: number, h: number, side: number, y: number, out: number, lobby = false) {
  const g = new THREE.PlaneGeometry(w, h).translate(side, y + h / 2, out), uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (lobby ? 0.85 : 0.1) + uv.getX(i) * 0.05, 0.55 + uv.getY(i) * 0.05);
  return g;
}

/** With the kit, real glazing and recesses (marks.ts) take the place of the painted glass. */
function build(kit: boolean) {
  const layers: Record<Layer, THREE.BufferGeometry[]> = { solid: [], glass: [], lit: [] };
  const boards: Board[] = [];
  const on = (f: Frame) => ({
    /** Box `w` along the wall, `h` high, `d` deep; centred on side/y/out. */
    box: (color: string, w: number, h: number, d: number, side: number, y: number, out: number, kind: Finish = 'stained') =>
      layers.solid.push(finish(tint(onWall(box(w, h, d, side, y, out), f), color), kind)),
    glass: (color: string, w: number, h: number, side: number, y: number, out: number) =>
      { if (!kit) layers.glass.push(tint(onWall(tiledPlane(w, h, side, y, out, 4.8, 9.6), f), color)); },
    /** Inside of a hole in the wall: back, ceiling, floor and cheeks. */
    recess: (back: string, side: string, x0: number, x1: number, y0: number, y1: number, d: number, soffit = side, cheeks: Finish = 'stained') => {
      const put = (color: string, w: number, h: number, dd: number, x: number, y: number, out: number, kind?: Finish) => layers.solid.push(finish(tint(onWall(box(w, h, dd, x, y, out), f), color), kind));
      const w = x1 - x0, h = y1 - y0, x = (x0 + x1) / 2, y = (y0 + y1) / 2;
      put(back, w, h, 0.1, x, y, -d - 0.05);
      put(soffit, w, 0.1, d, x, y1 + 0.05, -d / 2);
      put(side, w, 0.1, d, x, y0 - 0.05, -d / 2);
      for (const [at, s] of [[x0, -1], [x1, 1]] as const) put(side, 0.1, h, d, at + s * 0.05, y, -d / 2, cheeks);
    },
    /** Dark mirror glass from `y` up, in slim metal frames. */
    shopfront: (w: number, h: number, side: number, y: number, out: number, panes: number) => {
      const bar = (bw: number, bh: number, s: number, by: number) => layers.solid.push(finish(tint(onWall(box(bw, bh, 0.07, side + s, y + by, out + 0.03), f), '#34383d')));
      layers.glass.push(tint(onWall(clear(w, h, side, y, out), f), '#4a5f6b'));
      for (let i = 0; i <= panes; i++) bar(0.05, h, (i / panes - 0.5) * w, h / 2);
      for (const at of [0.03, h * 0.72, h - 0.03]) bar(w, 0.05, 0, at);
    },
    /** A framed glass entrance: two leaves with handles between fixed panes, and a pane above them. */
    doors: (w: number, h: number, side: number, y: number, out: number) => {
      const bar = (color: string, bw: number, bh: number, d: number, s: number, by: number) => layers.solid.push(finish(tint(onWall(box(bw, bh, d, side + s, y + by, out + d / 2), f), color)));
      const FRAME = '#c9ced2', leaf = Math.min(1.05, w * 0.27), head = Math.min(2.25, h * 0.78);
      layers.glass.push(tint(onWall(clear(w, h, side, y, out, true), f), '#93a9b3'));
      for (const s of [-w / 2 + 0.04, w / 2 - 0.04, -leaf, leaf]) bar(FRAME, 0.08, h, 0.09, s, h / 2);
      for (const at of [head, h - 0.04]) bar(FRAME, w, 0.08, 0.09, 0, at);
      for (const s of [-1, 1]) {
        bar(FRAME, leaf, 0.16, 0.07, (s * leaf) / 2, 0.08);
        bar(FRAME, 0.06, head, 0.07, s * 0.035, head / 2);
        bar('#5d646a', 0.035, 0.75, 0.13, s * 0.13, 1.1);
        bar('#e7ecee', leaf - 0.16, 0.07, 0.012, (s * leaf) / 2, 1.42); // the frosted strip that keeps people from walking into it
      }
    },
    lit: (color: string, w: number, h: number, side: number, y: number, out: number) =>
      layers.lit.push(tint(onWall(new THREE.PlaneGeometry(w, h).translate(side, y, out), f), color)),
    /** Slab whose plan is a polygon of [along the wall, out from it]. */
    slab: (color: string, plan: Vec2[], y: number, h: number) =>
      layers.solid.push(finish(tint(onWall(new THREE.ExtrudeGeometry(toShape(plan), { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y, 0), f), color))),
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

  for (const p of PILLARS) {
    const f = on({ ...p, yaw: p.yaw ?? 0, len: p.w }), r = p.w / 2, turn = (r0: number, r1: number, h: number, y: number) => layers.solid.push(finish(tint(new THREE.CylinderGeometry(r1, r0, h, 16).translate(p.x, y + h / 2, p.z), '#f0ede6'), 'stained'));
    turn(r, r * 0.92, p.h, 0);
    f.box('#c9c3b6', p.w + 0.22, 0.22, p.w + 0.22, 0, 0.11, 0);
    turn(r + 0.09, r + 0.02, 0.12, 0.22);
    // The tall ones pass through the portico, so they get a cap under each beam.
    for (const top of p.h > 7 ? [3.85, 8.92] : [p.h]) { turn(r * 0.95, r + 0.1, 0.16, top - 0.3); f.box('#e6e2d8', p.w + 0.24, 0.14, p.w + 0.24, 0, top - 0.07, 0); }
  }

  detail('ADMIN BLOCK', (wall, front) => {
    const f = on(front);
    // Curved maroon canopy over the drop-off.
    const curve: Vec2[] = Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * Math.PI; return [-4.7 * Math.cos(a), 1.4 + 1.7 * Math.sin(a)]; });
    f.slab('#7f4648', [[-4.7, 0], ...curve, [4.7, 0]], 5.6, 1.1);
    f.slab('#ece8df', [[-4.6, 0], ...curve.map(([x, z]): Vec2 => [x * 0.98, z - 0.06]), [4.6, 0]], 5.5, 0.12);
    f.box('#c5cbd1', 7, 0.06, 0.06, 0, 7.5, 1.5);
    f.box('#c5cbd1', 7, 0.06, 0.06, 0, 7.15, 1.5);
    f.sign('ADMINISTRATIVE BLOCK', CLEAR, 0, 6.15, 3.14, 7.6, 1);
    if (kit) {
      // Deep lobby: a gallery opening above, the plaque and a pierced strip on the beam, then the way in.
      f.recess('#e6e3dc', '#ece8df', -2.5, 2.5, 0.12, 5.1, 3.2);
      f.box('#2f353d', 4.2, 1.3, 0.04, 0, 4.3, -3.18);
      f.box('#c5cbd1', 4.2, 0.05, 0.05, 0, 4.05, -3.12);
      f.box('#8d8468', 3.6, 0.3, 0.04, 0, 2.72, -3.18);
      f.box('#9dbcd6', 0.04, 2.1, 1.4, -2.48, 1.3, -1.6);
      f.box('#8f3848', 0.04, 0.9, 1.3, 2.48, 1.7, -1.6);
      f.doors(3.6, 2.44, 0, 0.12, -3.17);
    } else {
      f.box('#9dbcd6', 5.2, 5.4, 0.12, 0, 2.7, 0.02);
      f.doors(4.2, 3.05, 0, 0.1, 0.1);
    }
    f.box('#2f353d', 5, 0.12, 1.2, 0, 0.06, 0.6);
    f.sign('B  ADMINISTRATIVE BLOCK', '#1d5fb8', 0, kit ? 3.3 : 4.2, kit ? -3.1 : 0.12, kit ? 2 : 3, 0.6);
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
    if (!kit) f.lit('#39444f', 3.6, 2.6, 0, 1.4, 0.18);
    f.glass('#a9c0d4', 2.4, 1.8, 5.6, 1.9, 0.18);
    f.sign('BANSURI GURU AUDITORIUM', '#455464', 0, 3.2, 0.22, 7, 0.6);
  });

  detail('DATA SCIENCE', (wall, front, b) => {
    const f = on(front), H = b.height;
    if (kit) for (const e of [0, 2]) {
      const w = wall(e);
      w.box('#f6f6f2', 2.3, 2.4, 0.5, 0, H - 1.3, 0.2);
      w.box('#5f6f7c', 2.6, 0.5, 0.8, 0, H - 0.1, 0.25);
    }
    f.box('#f6f6f2', front.len, 2.4, 0.5, 0, H - 1.3, 0.2);
    f.glass('#4fb3ad', front.len - 1.2, 1.7, 0, H - 1.3, 0.47);
    f.box(kit ? '#5f6f7c' : '#aeb6bd', front.len + 0.4, 0.5, 0.8, 0, H - 0.1, 0.25);
    f.doors(3.4, 2.7, 0, 0.05, 0.08);
    for (const s of [-4.2, 4.2]) f.glass('#c9d6dd', 2.6, 1.9, s, 1.7, 0.08);
    f.sign('CENTRE FOR DATA SCIENCE', '#1c62b5', 0, 3.25, 0.3, 5, 0.6);
    // Drive-through canopy towards the Auditorium.
    const side = wall(3);
    side.box('#e4dfd2', 5.4, 0.55, 3.6, 0, 3.65, 1.8);
    side.lit('#39444f', 1.8, 2.4, 0, 1.25, 0.06);
  });

  detail('C-BLOCK', (_wall, front) => {
    const f = on(front), LAVENDER = '#8f8dab';
    f.box(LAVENDER, 19.4, 1.1, 4.4, 0, 4.4, 2.2);
    f.box(LAVENDER, 22, 0.95, 0.6, 0, 9.4, 3.9);
    // Coping on top, a drip edge below, and joints between the cast panels.
    f.box('#a9a7bd', 19.6, 0.08, 4.5, 0, 4.98, 2.25);
    f.box('#7d7a98', 19.5, 0.07, 0.1, 0, 3.83, 4.42);
    for (const s of [-9.72, 9.72]) f.box('#7d7a98', 0.1, 0.07, 4.4, s, 3.83, 2.2);
    f.box('#a9a7bd', 22.2, 0.07, 0.72, 0, 9.9, 3.9);
    f.box('#7d7a98', 22.1, 0.06, 0.08, 0, 8.9, 4.22);
    for (let s = -7.76; s < 9; s += 3.88) if (Math.abs(s) > 5) f.box('#66647f', 0.03, 1.1, 0.03, s, 4.4, 4.4);
    for (let s = -8.25; s < 9; s += 2.75) f.box('#66647f', 0.03, 0.95, 0.03, s, 9.4, 4.2);
    for (const s of [-9.7, 9.7]) for (const o of [1.5, 3]) f.box('#66647f', 0.03, 1.1, 0.03, s, 4.4, o);
    for (const s of [-10.7, 10.7]) f.box(LAVENDER, 0.6, 0.95, 4, s, 9.4, 1.9);
    f.sign('ACADEMIC BLOCK', CLEAR, 0, 4.42, 4.44, 9, 0.95);
    f.box('#565b66', 4.6, 3.6, 0.4, 0, 1.8, 0.1);
    f.doors(3.8, 2.85, 0, 0.08, 0.32);
    for (const s of [-4.1, 4.1]) f.shopfront(3.4, 3.2, s, 0.15, 0.12, 3);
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
      if (!kit) for (let s = -frame.len / 2 + 1.5; s < frame.len / 2 - 1; s += 1.7) f.box('#f1f3f4', 0.95, 0.65, 0.4, s, FLOOR + 0.55, 0.28);
      if (!kit) for (let i = 1; i < n; i += 2) f.box('#7d8a96', 0.16, b.height - FLOOR, 0.16, (i - n / 2) * step, (b.height + FLOOR) / 2, 0.1);
    }
    on(_front).sign('S-BLOCK  SPORTS COMPLEX', '#1a55a8', -6, 3.15, 0.2, 7, 0.65);
  });

  detail('CENTRAL LIBRARY', (wall, front, b) => {
    const f = on(front), H = b.height, S = 3; // the portal is centred on the steps
    if (kit) {
      f.recess('#6b8794', '#dfe1e5', S - 3.4, S + 3.4, 1.2, 9.6, 2.7, '#6e747c', 'stone');
      f.box('#8f8e8c', 6.8, 1.1, 0.1, S, 0.6, -0.05);
      f.box('#e9edf0', 0.12, 2.9, 0.12, S - 1.7, 2.65, -2.5);
      f.box('#e9edf0', 0.12, 2.9, 0.12, S + 1.7, 2.65, -2.5);
    } else f.box('#6e747c', 8.4, 10.4, 0.1, S, 5.2, 0.02);
    f.glass('#a9cbd8', 6.8, 8.4, S, 5.3, 0.1);
    f.lit('#7fa3b2', 3.4, 2.6, S, 2.5, kit ? -2.52 : 0.14);
    if (!kit) for (const k of [-1.7, 0, 1.7]) f.box('#c8cdd2', 0.1, 8.4, 0.12, S + k, 5.3, 0.16);
    for (const s of [S - 4.75, S + 4.75]) f.box('#f1f2f4', 1.1, H + 0.6, 0.9, s, (H + 0.6) / 2, 0.3);
    if (!kit) f.box('#e4e5e8', 10.6, 0.9, 1, S, 10.8, 0.4);
    f.sign('CENTRAL LIBRARY', '#1b5ca8', S, 4.2, kit ? -2.38 : 0.26, 4.4, 0.75);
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
    if (!kit) for (let k = 1; k < 5; k++) for (const s of [-4, 4]) {
      yard.box('#eef0f2', 3, 0.7, 1, s, k * FLOOR + 0.35, 0.4);
      yard.box('#ffffff', 3, 0.06, 0.06, s, k * FLOOR + 0.95, 0.88);
    }
  });

  detail('E-BLOCK', (wall, front, b) => {
    const f = on(front), rear = wall(2), H = b.height, SLATE = '#8d94ad', RAIL = '#262b33';
    for (const w of [f, rear]) for (const s of [-22.6, -9, 3, 23.4]) w.box(SLATE, 1.6, H + 0.8, 0.5, s, (H + 0.8) / 2, 0.1);
    for (const e of [1, 3]) wall(e).box(SLATE, 5, H + 0.8, 0.4, 0, (H + 0.8) / 2, 0.1);
    // E-Gallery: a lit ground-floor colonnade above tiled steps.
    f.lit('#8f8a68', 17.6, 3, 13.5, 2.75, kit ? -2.15 : 0.06);
    if (kit) {
      f.recess('#d8d2b4', '#d8d2b4', 4.7, 22.3, 1.25, 4.25, 2.2);
      for (const s of [6.6, 10.9, 16, 20.4]) f.box('#33362f', 2, 2.3, 0.06, s, 2.4, -2.1);
    }
    f.box('#e8dfc6', 18.4, 0.5, 0.7, 13.5, 4.45, 0.3);
    for (let k = 0; k < 5; k++) f.box('#e8dfc6', 0.6, 3.1, 0.6, 13.5 + (k - 2) * 4.3, 2.75, 0.35);
    for (const y of [1.6, 1.85, 2.1]) for (const k of [-6.45, 6.45]) f.box('#bfc5cc', 3.6, 0.05, 0.05, 13.5 + k, y, 0.4);
    f.sign('E-GALLERY', '#8f3848', 13.5, 4.45, 0.68, 4, 0.5);
    f.sign('E-BLOCK', '#1661b8', -3, 4.7, 0.36, 5, 1.2);
    // Cantilevered white balconies stacked by the entrance corner.
    for (let k = 1; k < b.levels; k++) {
      const y = k * FLOOR + 1.4;
      f.box('#f0f2f5', 5, 1, 1.7, 19.6, y, 0.85);
      if (!kit) f.box('#2e3138', 4.4, 1.7, 0.1, 19.6, y + 1.35, 0.06);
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
  return { solid: lightUvs(merge(layers.solid)), glass: merge(layers.glass), lit: merge(layers.lit), boards };
}

export function LandmarkDetails({ kit = false }: { kit?: boolean }) {
  const evening = useStore((s) => s.evening), high = useStore((s) => s.quality === 'high');
  const g = useMemo(() => build(kit), [kit]);
  const plaster = useMemo(() => plasterMaterial(high), [high]);
  useEffect(() => () => plaster.dispose(), [plaster]);
  const curtain = useMemo(curtainWall, []), glow = useMemo(curtainGlow, []);
  return (
    <group>
      <mesh geometry={g.solid} material={plaster} castShadow receiveShadow />
      <mesh geometry={g.glass}>
        <meshStandardMaterial vertexColors {...curtain} bumpScale={BUMP} emissiveMap={glow} emissive="#ffffff" emissiveIntensity={evening ? 0.8 : 0} />
      </mesh>
      <mesh geometry={g.lit}><meshStandardMaterial vertexColors emissive="#ffc27a" emissiveIntensity={evening ? 0.75 : 0.02} roughness={0.5} /></mesh>
      {g.boards.map((b) => <Sign key={b.text} {...b} />)}
    </group>
  );
}
