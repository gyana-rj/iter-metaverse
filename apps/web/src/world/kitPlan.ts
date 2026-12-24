import { AREAS, type Building, lineDistance } from '@iter/shared';
import { BAY, FLOOR } from './facades.ts';
import { wallFrames, type Frame } from './geo.ts';

/** Parts of public/models/building-kit.glb, built by assets/blender/building_kit.py. Some also have a `_far` and a `_glass` model. */
export type Part = 'window' | 'grille' | 'door' | 'corridor' | 'balcony' | 'stair' | 'parapet' | 'sunshade' | 'ac_unit' | 'drainpipe' | 'water_tank';
/** `side` runs along the wall from its middle, `out` away from it, `wide` stretches the part along the wall. */
export interface Placed { part: Part; side: number; y: number; out: number; wide: number }
export interface Hole { x0: number; x1: number; y0: number; y1: number }
export interface Wall { frame: Frame; front: boolean; holes: Hole[]; parts: Placed[] }
/** A stair tower standing proud of the front wall. */
export interface Tower { side: number; w: number; face: number }

/** Openings the parts are modelled for. */
const OPENING = { window: { w: 1.6, h: 1.5 }, door: { w: 2.4, h: 2.7 }, corridor: { w: 2.7, h: 2.85 } } as const;
const SILL = 1, BALCONY = 3, STAIR = 3.4, CAP = 2;
/** How far the wall stands above the roof. */
export const UPSTAND = 0.55;
/** C-Block's lobby and portico come from LandmarkDetails.tsx, so its wall stays plain behind them. */
const LOBBY = 6.4;

const chance = (...n: number[]) => { const s = Math.sin(n.reduce((sum, v, i) => sum + v * [12.9898, 78.233, 37.719][i]!, 1)) * 43758.5453; return s - Math.floor(s); };

/** The chase camera squeezes between the futsal cage and the walls round it, so nothing may stick out of those. */
const PITCH = AREAS.find((a) => a.kind === 'futsal')!.polygon, ALLEY = 9;
const besidePitch = (f: Frame) => [-0.5, -0.25, 0, 0.25, 0.5].some((t) => lineDistance(f.x + Math.cos(f.yaw) * f.len * t, f.z - Math.sin(f.yaw) * f.len * t, [...PITCH, PITCH[0]!]) < ALLEY);

/** Chooses parts for every wall from its length, the number of floors and which side is the front. */
export function planWalls(b: Building, towers: readonly Tower[]): Wall[] {
  const frames = wallFrames(b), hostel = b.kind === 'hostel' || b.kind === 'ladies';
  const near = (f: Frame) => Math.hypot(f.x - b.sign.x, f.z - b.sign.z);
  const front = frames.indexOf(frames.reduce((a, f) => (near(f) < near(a) ? f : a)));
  const longest = frames.reduce((a, f, i) => (i !== front && f.len > (frames[a]?.len ?? 0) ? i : a), -1);
  return frames.map((frame, n) => {
    const { len } = frame, isFront = n === front, clear = besidePitch(frame), holes: Hole[] = [], parts: Placed[] = [];
    const put = (part: Part, side: number, y: number, wide = 1, out = 0) => parts.push({ part, side, y, out, wide });
    const open = (part: keyof typeof OPENING, side: number, y: number, wide = 1) => {
      const { w, h } = OPENING[part];
      holes.push({ x0: side - (w * wide) / 2, x1: side + (w * wide) / 2, y0: y, y1: y + h });
      put(part, side, y, wide);
    };
    // Coping all the way round, running just past each corner.
    const caps = Math.max(1, Math.round(len / CAP)), run = (len + 0.18) / caps;
    for (let i = 0; i < caps; i++) put('parapet', (i + 0.5) * run - (len + 0.18) / 2, b.height + UPSTAND, run / CAP);
    if (len < 3) return { frame, front: isFront, holes, parts };

    const own = isFront ? towers : !hostel && n === longest ? [{ side: 0, w: STAIR + 0.4, face: 0 }] : [];
    for (const t of own) for (let f = 0; f < b.levels; f++) put('stair', t.side, f * FLOOR, (t.w - 0.4) / STAIR, t.face);
    // What is left between the towers is split into bays.
    const edges = [-len / 2, ...[...own].sort((p, q) => p.side - q.side).flatMap((t) => [t.side - t.w / 2, t.side + t.w / 2]), len / 2];
    for (let k = 0; k < edges.length; k += 2) {
      const from = edges[k]!, room = edges[k + 1]! - from;
      if (room < 2.4) continue;
      const bays = Math.max(1, Math.round(room / BAY)), w = room / bays, wide = Math.min(1.25, (w * 0.6) / OPENING.window.w);
      for (let i = 0; i < bays; i++) for (let f = 0; f < b.levels; f++) {
        const side = from + (i + 0.5) * w, y = f * FLOOR, middle = isFront ? hostel : i > 0 && i < bays - 1;
        if (!hostel && isFront && f === 0 && Math.abs(side) - w / 2 < LOBBY) continue;
        if (hostel && isFront && f === 0 && i === (bays - 1) / 2) { open('door', side, 0, Math.min(1, (w - 0.4) / OPENING.door.w)); continue; }
        // Recessed bays stay away from corners, where two of them would meet inside the building.
        if (hostel && f > 0 && middle) {
          const fit = Math.min(1, (w - 0.05) / BALCONY);
          open('corridor', side, y, fit);
          put('balcony', side, y, fit);
          continue;
        }
        open('window', side, y + SILL, wide);
        if (!clear) put('sunshade', side, y + SILL + OPENING.window.h + 0.17, wide);
        if (hostel || f === 0) put('grille', side, y + SILL, wide);
        if (!clear && f > 0 && chance(n, i, f) < (hostel ? 0.4 : 0.3)) put('ac_unit', side, y + 0.18);
      }
    }
    if (len > 6 && !clear) for (let f = 0; f < b.levels; f++) put('drainpipe', len / 2 - 0.16, f * FLOOR);
    return { frame, front: isFront, holes, parts };
  });
}

const GLAZED = new Set<Part>(['window', 'corridor', 'stair', 'door']), LIT = 0.4;
/** The panes of one wall with the light on in the evening: two in every five neighbours along a floor, picked at random. */
export function lights(wall: number, parts: readonly Placed[]) {
  const panes = parts.filter((p) => GLAZED.has(p.part)).sort((a, b) => a.y - b.y || a.side - b.side), on = new Set<Placed>();
  for (let i = 0; i < panes.length; i += 5) {
    const five = panes.slice(i, i + 5).map((p) => ({ p, at: chance(wall, Math.round(p.side * 10), Math.round(p.y)) })).sort((a, b) => a.at - b.at);
    for (const { p } of five.slice(0, Math.round(five.length * LIT))) on.add(p);
  }
  return on;
}
