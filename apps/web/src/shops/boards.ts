import { SHOPS, type ShopId } from '@iter/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture } from '../world/labels.ts';

type Ctx = CanvasRenderingContext2D;
/** A flat thing with words on it. `out` is how far it stands in front of the shop, `lean` tips its top back. Sizes in metres, pixels per metre in `fine`. */
interface Board { shop: ShopId; u: number; y: number; out: number; w: number; h: number; yaw?: number; lean?: number; fine?: number; paint: (c: Ctx, w: number, h: number) => void }
const SANS = '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", Arial, sans-serif', HAND = '"Chalkboard SE", "Comic Sans MS", "Segoe Print", cursive';

/** Words as large as the space allows. */
function words(c: Ctx, text: string, x: number, y: number, w: number, size: number, color: string, font = SANS, weight = 800, edge?: string) {
  c.font = `${weight} ${size}px ${font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  if (edge) { c.strokeStyle = edge; c.lineWidth = size * 0.12; c.strokeText(text, x, y, w); }
  c.fillStyle = color;
  c.fillText(text, x, y, w);
}
const fill = (c: Ctx, w: number, h: number, top: string, low = top) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, low); c.fillStyle = g; c.fillRect(0, 0, w, h); };
/** Faded corners, drips and scratches. */
function age(c: Ctx, w: number, h: number, seed: number) {
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) {
    c.fillStyle = `rgba(${r() < 0.6 ? '60,40,20' : '255,250,235'},${0.03 + r() * 0.08})`;
    const x = r() * w;
    c.fillRect(x, 0, 1 + r() * 4, h * (0.2 + r() * 0.8));
  }
  for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(70,45,25,${r() * 0.3})`; c.fillRect(r() < 0.5 ? r() * w * 0.05 : w - r() * w * 0.05, r() * h, 1 + r() * 5, 1 + r() * 5); }
}
const prices = (c: Ctx, w: number, h: number, title: string, rows: readonly string[], paper: string, ink: string, head: string) => {
  fill(c, w, h, paper);
  words(c, title, w / 2, h * 0.11, w * 0.9, h * 0.13, head, HAND);
  rows.forEach((row, i) => words(c, row, w / 2, h * (0.27 + (i * 0.7) / rows.length), w * 0.88, Math.min(h * 0.105, (h * 0.6) / rows.length), ink, HAND, 600));
};

const BOARDS: readonly Board[] = [
  { shop: 'dahi', u: 0, y: 2.74, out: 0.565, w: 3.68, h: 0.8, paint: (c, w, h) => {
    fill(c, w, h, '#0b5f86', '#0e86ac');
    c.fillStyle = 'rgba(255,255,255,0.14)';
    for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(w * (0.02 + i * 0.12), h); c.lineTo(w * (0.08 + i * 0.12), h * 0.55); c.lineTo(w * (0.13 + i * 0.12), h); c.fill(); }
    words(c, 'DAHI', w / 2, h * 0.46, w * 0.6, h * 0.86, '#ffffff', SANS, 900, '#063a55');
    words(c, 'ICE', w * 0.12, h * 0.45, w * 0.2, h * 0.42, '#bff1ff', SANS, 900);
    words(c, 'BARF', w * 0.88, h * 0.45, w * 0.2, h * 0.42, '#bff1ff', SANS, 900);
    words(c, 'ICE BLOCKS  •  ICE CUBES', w / 2, h * 0.9, w * 0.6, h * 0.14, '#ffe27a');
    age(c, w, h, 11);
  } },
  { shop: 'dahi', u: -1.02, y: 1.55, out: -2.868, w: 0.9, h: 0.62, fine: 200, paint: (c, w, h) => { prices(c, w, h, 'TODAY', ['Cup of cubes', 'HUGE block', 'Mind the wet floor!'], '#e8f6f8', '#12455c', '#b4291f'); age(c, w, h, 5); } },
  { shop: 'momos', u: 0, y: 2.78, out: -0.195, w: 2.94, h: 0.5, paint: (c, w, h) => {
    fill(c, w, h, '#a3160f', '#d1261a');
    words(c, 'MAMAN MOMOS', w / 2, h * 0.44, w * 0.94, h * 0.74, '#ffd84a', SANS, 900, '#4e0805');
    words(c, 'STEAMED  •  FRIED  •  SPICY', w / 2, h * 0.88, w * 0.7, h * 0.17, '#fff2d2');
    age(c, w, h, 23);
  } },
  { shop: 'momos', u: 0, y: 0.52, out: -0.345, w: 2.5, h: 0.5, paint: (c, w, h) => { c.clearRect(0, 0, w, h); words(c, 'HOT MOMOS', w / 2, h * 0.5, w * 0.8, h * 0.62, '#ffe9b0', SANS, 900); } },
  // On the stand beside the stall; it leans as the frame in shops.py does.
  { shop: 'momos', u: -1.75, y: 0.66, out: 0.045, w: 0.37, h: 0.8, lean: 0.159, fine: 420, paint: (c, w, h) => { prices(c, w, h, 'MENU', ['Steamed', 'Fried', 'Spicy', '', 'Red chutney', 'is free!'], '#1f2a24', '#f3efe0', '#ffcf4a'); age(c, w, h, 9); } },
  { shop: 'books', u: 0, y: 2.89, out: 0.705, w: 3.62, h: 0.74, paint: (c, w, h) => {
    fill(c, w, h, '#ffd94d', '#f7bd27');
    c.fillStyle = '#17427e';
    c.fillRect(0, h * 0.72, w, h * 0.28);
    words(c, 'BOOK ISLAND', w / 2, h * 0.38, w * 0.92, h * 0.68, '#17427e', SANS, 900);
    words(c, 'XEROX  •  PRINT  •  SPIRAL BINDING', w / 2, h * 0.865, w * 0.9, h * 0.2, '#ffffff');
    age(c, w, h, 31);
  } },
  { shop: 'books', u: -0.55, y: 0.58, out: -0.21, w: 1.9, h: 0.5, paint: (c, w, h) => { fill(c, w, h, '#f7f3e6'); c.strokeStyle = '#17427e'; c.lineWidth = h * 0.05; c.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9); words(c, 'NOTES  •  LAB FILES  •  PROJECTS', w / 2, h * 0.36, w * 0.88, h * 0.26, '#17427e'); words(c, 'Ready in five minutes', w / 2, h * 0.7, w * 0.8, h * 0.22, '#b4291f', HAND); age(c, w, h, 3); } },
  { shop: 'books', u: 1.08, y: 0.42, out: -0.305, w: 0.3, h: 0.12, fine: 500, paint: (c, w, h) => { fill(c, w, h, '#17427e'); words(c, 'XEROX', w / 2, h / 2, w * 0.8, h * 0.66, '#ffffff'); } },
  { shop: 'gayatri', u: 0, y: 2.89, out: 0.705, w: 3.82, h: 0.78, paint: (c, w, h) => {
    fill(c, w, h, '#8f1f5f', '#c03a83');
    c.fillStyle = '#ffd9ea';
    for (const x of [0.1, 0.9]) for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(w * x + Math.cos(k * 1.047) * h * 0.15, h * 0.44 + Math.sin(k * 1.047) * h * 0.15, h * 0.1, 0, 7); c.fill(); }
    c.fillStyle = '#ffcf4a';
    for (const x of [0.1, 0.9]) { c.beginPath(); c.arc(w * x, h * 0.44, h * 0.09, 0, 7); c.fill(); }
    words(c, 'GAYATRI', w / 2, h * 0.42, w * 0.66, h * 0.76, '#ffffff', SANS, 900, '#4b0c30');
    words(c, 'PRINTING  •  STATIONERY  •  COSMETICS', w / 2, h * 0.88, w * 0.86, h * 0.17, '#ffe27a');
    age(c, w, h, 47);
  } },
  { shop: 'gayatri', u: -0.38, y: 0.205, out: -0.215, w: 2.3, h: 0.17, paint: (c, w, h) => { c.clearRect(0, 0, w, h); words(c, 'PENS   NOTEBOOKS   FILES   BINDIS   CLIPS', w / 2, h / 2, w * 0.96, h * 0.72, '#ffd9ea'); } },
  { shop: 'gayatri', u: 1.33, y: 0.45, out: -0.295, w: 0.58, h: 0.36, fine: 320, paint: (c, w, h) => { fill(c, w, h, '#fff6e0'); words(c, 'POSTERS', w / 2, h * 0.34, w * 0.86, h * 0.36, '#8f1f5f'); words(c, 'printed here', w / 2, h * 0.7, w * 0.8, h * 0.26, '#444', HAND); } },
];

/** Every word on all four shops: one texture and one geometry, so one draw. */
export function makeBoards() {
  const W = 2048, pad = 4;
  // Packed in rows, the tallest first.
  const items = BOARDS.map((b) => ({ b, pw: Math.round(b.w * (b.fine ?? 250)), ph: Math.round(b.h * (b.fine ?? 250)), x: 0, y: 0 })).sort((p, q) => q.ph - p.ph);
  let x = 0, y = 0, row = 0;
  for (const i of items) {
    if (x + i.pw > W) { x = 0; y += row + pad; row = 0; }
    Object.assign(i, { x, y });
    x += i.pw + pad;
    row = Math.max(row, i.ph);
  }
  const H = Math.ceil((y + row) / 4) * 4;
  const map = canvasTexture(W, H, (c) => items.forEach(({ b, pw, ph, x, y }) => { c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, pw, ph); c.clip(); b.paint(c, pw, ph); c.restore(); }));
  const geometry = mergeGeometries(items.map(({ b, pw, ph, x, y }) => {
    const s = SHOPS.find((q) => q.id === b.shop)!, g = new THREE.PlaneGeometry(b.w, b.h), uv = g.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * pw) / W, 1 - (y + (1 - uv.getY(i)) * ph) / H);
    return g.rotateX(-(b.lean ?? 0)).rotateY(b.yaw ?? 0).translate(b.u, b.y, b.out).rotateY(s.yaw).translate(s.x, 0, s.z);
  }))!;
  return { map, geometry };
}
