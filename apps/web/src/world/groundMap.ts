import { AREAS, BOUNDS, BUILDINGS, CAFETERIA, GARDEN, GATE, PROPS, ROADS, SHOPS, type Vec2, fromShop } from '@iter/shared';
import * as THREE from 'three';
import { random } from './labels.ts';
import { LAWNS, PAD, WAYS } from './lawns.ts';

const [X0, Z0, X1, Z1] = BOUNDS;
export const ORIGIN = new THREE.Vector2(X0, Z0), SIZE = new THREE.Vector2(X1 - X0, Z1 - Z0);

function sheet(width: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = Math.round((width * SIZE.y) / SIZE.x);
  const c = canvas.getContext('2d', { willReadFrequently: true })!, k = width / SIZE.x;
  c.lineJoin = c.lineCap = 'round';
  const trace = (pts: readonly Vec2[], closed: boolean) => {
    c.beginPath();
    pts.forEach(([x, z], i) => c[i ? 'lineTo' : 'moveTo']((x - X0) * k, (z - Z0) * k));
    if (closed) c.closePath();
  };
  return {
    canvas, c, k,
    fill: (pts: readonly Vec2[], color: string) => { trace(pts, true); c.fillStyle = color; c.fill(); },
    line: (pts: readonly Vec2[], metres: number, color: string, closed = false) => { trace(pts, closed); c.strokeStyle = color; c.lineWidth = metres * k; c.stroke(); },
    dot: (x: number, z: number, r: number, color: string) => { c.beginPath(); c.arc((x - X0) * k, (z - Z0) * k, r * k, 0, 7); c.fillStyle = color; c.fill(); },
  };
}
const slabs = [...GARDEN.platforms, ...GARDEN.terraces.slice(0, 1), GARDEN.statue, GARDEN.pylon];
const square = (s: { x: number; z: number; w: number; d: number }): Vec2[] => [[s.x - s.w / 2, s.z - s.d / 2], [s.x + s.w / 2, s.z - s.d / 2], [s.x + s.w / 2, s.z + s.d / 2], [s.x - s.w / 2, s.z + s.d / 2]];
/** The shops' floors, with the strip their customers stand on. */
const floors = SHOPS.map((s) => ([[-1, -s.d], [1, -s.d], [1, 0.9], [-1, 0.9]] as const).map(([k, out]): Vec2 => { const p = fromShop(s, k * (s.w / 2 + 0.2), out); return [p.x, p.z]; }));
const courts = AREAS.filter((a) => a.kind !== 'garden');

/**
 * Painted from the layout, so it follows any building the editor moves.
 * Red: worn earth along paths and roads. Green: large soft patches. Blue: shade where walls and trunks meet the ground.
 */
export function groundMap() {
  const s = sheet(1024), { c, canvas } = s, rnd = random(19);
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  // Patches: noise at four sizes, each a tiny random picture stretched over the campus.
  for (const [metres, strength] of [[46, 0.36], [19, 0.3], [8, 0.2], [3, 0.14]] as const) {
    const n = document.createElement('canvas');
    n.width = Math.ceil(SIZE.x / metres);
    n.height = Math.ceil(SIZE.y / metres);
    const nc = n.getContext('2d')!;
    for (let y = 0; y < n.height; y++) for (let x = 0; x < n.width; x++) {
      nc.fillStyle = `rgb(0,${Math.round(rnd() * 255 * strength)},0)`;
      nc.fillRect(x, y, 1, 1);
    }
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(n, 0, 0, canvas.width, canvas.height);
  }
  // Each soft edge is a stack of ever narrower strokes.
  const STEPS = 7, step = (n: number, channel: 'r' | 'b') => (channel === 'r' ? `rgb(${n},0,0)` : `rgb(0,0,${n})`);
  const soft = (pts: readonly Vec2[], inner: number, outer: number, strength: number, channel: 'r' | 'b', closed = false) => {
    for (let i = 0; i < STEPS; i++) s.line(pts, inner + ((outer - inner) * (i + 1)) / STEPS, step(Math.round((255 * strength) / STEPS), channel), closed);
  };
  for (const r of ROADS) soft(r.points, r.width, r.width + 5, r.kind === 'path' ? 0.95 : 0.8, 'r');
  for (const r of LAWNS.paths) soft(r.points, r.width, r.width + 1.8, 0.5, 'r');
  for (const p of LAWNS.pads) for (let i = 1; i <= STEPS; i++) s.dot(p.x, p.z, PAD + (i / STEPS) * 0.9, step(18, 'r'));
  soft(GARDEN.walkway, 1.7, 3, 0.5, 'r');
  for (const b of BUILDINGS) {
    soft(b.polygon, 3, 5.4, 0.4, 'r', true);
    soft(b.polygon, 0.2, 3.4, 0.85, 'b', true);
  }
  for (const a of courts) soft(a.polygon, 0.2, 2.4, 0.5, 'r', true);
  for (const q of slabs) soft(square(q), 0.1, 1.4, 0.8, 'b', true);
  for (const f of floors) { s.fill(f, step(150, 'r')); soft(f, 0.1, 1.6, 0.6, 'r', true); soft(f, 0.1, 0.9, 0.5, 'b', true); }
  for (const [x, z, , size] of [...PROPS.trees, ...PROPS.palms]) for (let i = 1; i <= STEPS; i++) {
    s.dot(x, z, (i / STEPS) * 1.5 * size, step(20, 'r'));
    s.dot(x, z, (i / STEPS) * 1.1 * size, step(22, 'b'));
  }
  for (const [x, z] of [...PROPS.benches, ...LAWNS.benches]) for (let i = 1; i <= STEPS; i++) s.dot(x, z, (i / STEPS) * 1.1, step(17, 'b'));
  // Traffic keeps the middle of a road clean; only its edges stay dusty.
  c.globalCompositeOperation = 'multiply';
  for (const r of WAYS) for (const trim of [0.5, 0.9]) s.line(r.points, r.width - trim, '#50ffff');

  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

/** Answers "is this open ground?", for scattering plants. Two pixels per metre are plenty. */
export function openGround() {
  const s = sheet(512), { c, canvas } = s;
  c.fillStyle = '#0f0'; // green: grass can grow, red: near a path or road, where leaves collect
  c.fillRect(0, 0, canvas.width, canvas.height);
  for (const r of WAYS) s.line(r.points, r.width + 1.6, '#ff0');
  for (const r of WAYS) s.line(r.points, r.width + 0.7, '#f00');
  for (const p of LAWNS.pads) s.dot(p.x, p.z, PAD + 0.3, '#f00');
  s.line(GARDEN.walkway, 2.2, '#f00');
  for (const b of BUILDINGS) { s.fill(b.polygon, '#000'); s.line(b.polygon, 3.8, '#000', true); }
  for (const a of courts) { s.fill(a.polygon, '#000'); s.line(a.polygon, 1.6, '#000', true); }
  s.fill(CAFETERIA.plaza, '#000');
  for (const q of slabs) { s.fill(square(q), '#000'); s.line(square(q), 0.5, '#000', true); }
  for (const f of floors) { s.fill(f, '#000'); s.line(f, 0.4, '#000', true); }
  const { tower } = GATE;
  s.fill(square({ x: tower.x, z: tower.z, w: tower.base + 1, d: tower.base + 1 }), '#000');
  s.fill(square({ x: GATE.x, z: GATE.z, w: GATE.opening + GATE.pillar * 2 + 1, d: GATE.depth + 1 }), '#000');
  const { data } = c.getImageData(0, 0, canvas.width, canvas.height);
  return (x: number, z: number) => {
    const i = Math.floor((x - X0) * s.k), j = Math.floor((z - Z0) * s.k);
    if (i < 0 || j < 0 || i >= canvas.width || j >= canvas.height) return { grass: false, edge: false };
    const at = (j * canvas.width + i) * 4;
    return { grass: data[at + 1]! > 127, edge: data[at]! > 127 };
  };
}
