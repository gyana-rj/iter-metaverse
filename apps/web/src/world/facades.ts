import type { Building } from '@iter/shared';
import * as THREE from 'three';
import { canvasTexture, random, relief, surface } from './labels.ts';

export const FLOOR = 3.6, BAY = 3.2, TILE = 4;
/** Emissive strength of real light fittings in the evening: well past the bloom threshold in Effects.tsx. */
export const LAMP_GLOW = 7;
/** How strongly painted relief bends the light. */
export const BUMP = 1.6;
const S = 512, B = S / TILE;

interface Look {
  wall: string; band: string; glass: string; frame: string;
  /** Horizontal joints: stone cladding or brick panels. */
  grooves?: number;
  /** Which bays have a window. Default: all. */
  windows?: (i: number) => boolean;
  accent?: string;
}
export const LOOKS: Record<Building['style'], Look> = {
  beige: { wall: '#e6dcc5', band: '#cdbd9c', glass: '#2e3540', frame: '#f4efe4' },
  white: { wall: '#ece8df', band: '#f6f4ef', glass: '#1e2f44', frame: '#eef1f4' },
  mauve: { wall: '#c3bbc6', band: '#978c9b', glass: '#2b2a31', frame: '#f4efe4' },
  mustard: { wall: '#dcc48b', band: '#c1974a', glass: '#2b2a31', frame: '#f4efe4' },
  coolGrey: { wall: '#d9dce3', band: '#c3c8d4', glass: '#2e3138', frame: '#f4f6f9' },
  stone: { wall: '#e4e5e8', band: '#d2d4d9', glass: '#38566a', frame: '#f1f2f4', grooves: 14, windows: (i) => i % 4 === 1 },
  maroon: { wall: '#8c4a50', band: '#74393f', glass: '#1b94c4', frame: '#e6e8ea', grooves: 10, windows: () => false },
  cream: { wall: '#e4e0ce', band: '#cfcbb8', glass: '#5f85a6', frame: '#aeb5bc' },
  panel: { wall: '#eceff2', band: '#c9cfd6', glass: '#5e6e7d', frame: '#cfd5dc' },
  rose: { wall: '#f1e6e3', band: '#b8577a', glass: '#3b3440', frame: '#fbf6f4', accent: '#b8577a' },
};

const repeating = (t: THREE.CanvasTexture) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
type Ctx = CanvasRenderingContext2D;

/** Matte render: trowel grain, faint rain streaks, and cladding joints where a style has them. */
function plaster(c: Ctx, r: Ctx, { wall, grooves }: Pick<Look, 'wall' | 'grooves'>) {
  c.fillStyle = wall;
  c.fillRect(0, 0, S, S);
  r.fillStyle = relief(0.7, 0.9);
  r.fillRect(0, 0, S, S);
  const rnd = random(7);
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * S, y = rnd() * S, w = 1 + rnd() * 2.5, h = 1 + rnd() * 2.5;
    c.fillStyle = i % 2 ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.06)';
    c.fillRect(x, y, w, h);
    r.fillStyle = i % 2 ? relief(0.67, 0.96) : relief(0.73, 0.84);
    r.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 34; i++) {
    const x = rnd() * S, y = Math.floor(rnd() * TILE) * B, w = 2 + rnd() * 7, h = B * (0.3 + rnd() * 0.6);
    const g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(62,54,44,0.13)');
    g.addColorStop(1, 'rgba(62,54,44,0)');
    c.fillStyle = g;
    c.fillRect(x, y, w, h);
  }
  if (grooves) for (let y = 0; y < S; y += grooves) for (let x = 0; x < S; x += 64) {
    const drop = ((x / 64) % 3) * 3; // staggered courses
    c.fillStyle = 'rgba(0,0,0,0.14)';
    c.fillRect(x, y + drop, 64, 1.5);
    c.fillStyle = 'rgba(255,255,255,0.14)';
    c.fillRect(x, y + drop + 1.5, 64, 1);
    r.fillStyle = relief(0.45, 1);
    r.fillRect(x, y + drop, 64, 2);
  }
}
/** Fills the same rectangle on both canvases. */
const both = (c: Ctx, r: Ctx) => (color: string | CanvasGradient, depth: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
  r.fillStyle = depth;
  r.fillRect(x, y, w, h);
};
const GLASS = relief(0.3, 0.07, 0.85), FRAME = relief(0.6, 0.45), SLAB = relief(0.95, 0.85);

/** Bare render for kerbs, paving skirts and boundary walls. */
export const concrete = (color = '#ffffff') => surface(S, S, (c, r) => plaster(c, r, { wall: color }));

/** 4 x 4 window bays in deep surrounds. */
export function windowWall(style: Building['style']) {
  const look = LOOKS[style];
  return surface(S, S, (c, r) => {
    plaster(c, r, look);
    const fill = both(c, r);
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const x = i * B, y = j * B;
      fill(look.band, SLAB, x, y + B - 7, B, 7);
      fill('rgba(30,30,40,0.22)', relief(0.55, 1), x, y, B, 3); // recess under the slab above
      if (look.windows && !look.windows(i)) continue;
      c.fillStyle = 'rgba(30,36,48,0.28)';
      c.fillRect(x + 32, y + 30, 72, 72);
      fill(look.frame, FRAME, x + 27, y + 25, 74, 72);
      const g = c.createLinearGradient(0, y + 32, 0, y + 90);
      g.addColorStop(0, look.glass);
      g.addColorStop(1, '#27313d');
      fill(g, GLASS, x + 34, y + 32, 60, 58);
      c.fillStyle = 'rgba(150,178,200,0.4)'; // tint of the sky it mirrors
      c.fillRect(x + 34, y + 32, 60, 58);
      if ((i * 5 + j * 3) % 4 === 1) { c.fillStyle = 'rgba(226,214,190,0.5)'; c.fillRect(x + 34, y + 32, 13, 58); } // curtain
      fill(look.frame, FRAME, x + 62, y + 32, 4, 58);
      fill('#f2f3f5', SLAB, x + 23, y + 95, 82, 6);
    }
  });
}

/** 4 x 4 balcony bays: the shaded back wall with a door, a window and the odd curtain. The slabs and parapets are real geometry. */
export function balconyWall(style: Building['style']) {
  const look = LOOKS[style];
  const cloth = ['#8a5a63', '#5c7391', '#b79a5b', '#6f8068'];
  return surface(S, S, (c, r) => {
    plaster(c, r, look);
    const fill = both(c, r);
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const x = i * B, y = j * B, k = i * 7 + j * 5;
      const g = c.createLinearGradient(0, y + 14, 0, y + 108);
      g.addColorStop(0, '#68655f');
      g.addColorStop(1, '#a09a90');
      fill(g, relief(0.4, 0.95), x + 12, y + 12, 104, 97);
      fill('#4a3a31', relief(0.32, 0.6), x + 24, y + 32, 30, 77);
      fill(look.frame, FRAME, x + 63, y + 31, 44, 42);
      fill('#56646f', GLASS, x + 66, y + 34, 38, 36);
      fill(look.frame, FRAME, x + 84, y + 34, 2, 36);
      if (k % 3 !== 1) fill(cloth[k % 4]!, relief(0.5, 1), x + (k % 2 ? 66 : 26), y + 34, 15, k % 2 ? 36 : 58);
      fill('#f2efe8', SLAB, x, y + 109, B, 8);
      fill('rgba(30,30,40,0.3)', relief(0.5, 1), x, y + 117, B, 6);
    }
  });
}

/** Lit rooms for the evening. The panes line up with `windowWall` or `balconyWall`, so every style shares two of these. */
export function glowMap(balcony: boolean) {
  return repeating(canvasTexture(256, 256, (c) => {
    c.scale(0.5, 0.5);
    c.fillStyle = '#000';
    c.fillRect(0, 0, S, S);
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      if ((i * 7 + j * 5) % 5 > 1) continue; // two rooms in five have the light on
      const x = i * B, y = j * B;
      if (balcony) {
        // The tube light is bright enough to bloom; the room and the wall it washes are not.
        c.fillStyle = '#3a2a18';
        c.fillRect(x + 12, y + 12, 104, 40);
        c.fillStyle = (i + j) % 2 ? '#7a5026' : '#8a6434';
        c.fillRect(x + 66, y + 34, 38, 36);
        c.fillStyle = '#fff0cf';
        c.fillRect(x + 46, y + 18, 36, 5);
      } else {
        c.fillStyle = (i + j) % 2 ? '#e09a48' : '#f0b868';
        c.fillRect(x + 34, y + 32, 28, 58);
        c.fillRect(x + 66, y + 32, 28, 58);
      }
    }
  }));
}

/** The Cafeteria's large white cladding panels. One tile is 12.8 x 14.4 m. */
export function panelWall() {
  return surface(S, S, (c, r) => {
    plaster(c, r, LOOKS.panel);
    for (let y = 0; y < S; y += 128) for (let x = 0; x < S; x += 102.4) {
      c.strokeStyle = '#b9c1ca';
      c.lineWidth = r.lineWidth = 2.5;
      c.strokeRect(x, y, 102.4, 128);
      r.strokeStyle = relief(0.35, 1);
      r.strokeRect(x, y, 102.4, 128);
      c.strokeStyle = '#f9fbfc';
      c.lineWidth = 1;
      c.strokeRect(x + 2, y + 2, 98.4, 124);
    }
  });
}

/** Reflective curtain wall, 4 x 8 panes. One tile is 4.8 x 9.6 m. */
export function curtainWall() {
  return surface(256, 512, (c, r) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#d4e0e8');
    g.addColorStop(1, '#b4c4cf');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 512);
    for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
      c.fillStyle = `rgba(${(i * 3 + j * 5) % 2 ? '255,255,255' : '10,30,50'},${0.05 + ((i * 7 + j * 3) % 4) * 0.04})`;
      c.fillRect(i * 64, j * 64, 64, 64);
      // Neighbouring panes are never quite as clean, so reflections break up along the mullions.
      r.fillStyle = relief(0.4, 0.05 + ((i * 7 + j * 3) % 4) * 0.03, 0.9);
      r.fillRect(i * 64, j * 64, 64, 64);
      c.strokeStyle = '#1a2733';
      r.strokeStyle = relief(0.8, 0.5, 0.3);
      c.lineWidth = r.lineWidth = 5;
      c.strokeRect(i * 64, j * 64, 64, 64);
      r.strokeRect(i * 64, j * 64, 64, 64);
    }
  });
}

/** Rooms behind the curtain wall in the evening: two panes in five are lit. */
export function curtainGlow() {
  return repeating(canvasTexture(64, 128, (c) => {
    for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) {
      c.fillStyle = (i * 7 + j * 3 + (j >> 1)) % 5 < 2 ? ['#c98c48', '#b0783c'][(i + j) % 2]! : '#141a26';
      c.fillRect(i * 16, j * 16, 16, 16);
    }
    c.fillStyle = '#4e3820'; // the pane that shop fronts stretch over a whole lobby
    c.fillRect(0, 48, 16, 16);
  }));
}

/** Brick shop front with lit shelves. */
export function stallWall() {
  return canvasTexture(512, 256, (c) => {
    c.fillStyle = '#b8a294';
    c.fillRect(0, 0, 512, 256);
    for (let j = 0; j < 16; j++) for (let i = -1; i < 16; i++) {
      c.fillStyle = (i * 3 + j) % 4 ? '#6e4e44' : '#7d5a4e';
      c.fillRect(i * 34 + (j % 2) * 17, j * 16, 31, 13);
    }
    const goods = ['#d82b24', '#f3c33b', '#ffffff', '#2f7fd0', '#e07a2c', '#58a845'];
    for (const y of [84, 132]) {
      c.fillStyle = '#fff1cf';
      c.fillRect(40, y - 34, 432, 40);
      for (let i = 0; i < 26; i++) {
        c.fillStyle = goods[(i * 5 + y) % 6]!;
        c.fillRect(46 + i * 16.4, y - 26 + (i % 3) * 3, 11, 26 - (i % 3) * 3);
      }
      c.fillStyle = '#d9dde0';
      c.fillRect(36, y, 440, 6);
    }
  });
}

/** See-through netting for court fences. */
export function netting() {
  return repeating(canvasTexture(64, 64, (c) => {
    c.clearRect(0, 0, 64, 64);
    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.fillRect(0, 0, 64, 64);
    c.strokeStyle = 'rgba(255,255,255,0.75)';
    c.lineWidth = 3;
    for (let k = -64; k <= 64; k += 32) {
      c.beginPath();
      c.moveTo(k, 0); c.lineTo(k + 64, 64);
      c.moveTo(k + 64, 0); c.lineTo(k, 64);
      c.stroke();
    }
  }));
}
