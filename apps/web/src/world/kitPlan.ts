import { AREAS, type Building, lineDistance } from '@iter/shared';
import { designOf } from './designs.ts';
import { FLOOR } from './facades.ts';
import { wallFrames, type Frame } from './geo.ts';
import { marksOf } from './marks.ts';

/** Parts of public/models/building-kit.glb, built by assets/blender/building_kit.py. Some also have a `_far` and a `_glass` model. */
export type WindowPart = 'window' | 'tall' | 'punched' | 'grid';
export type Balcony = 'balcony' | 'balcony_bars' | 'balcony_jali' | 'balcony_box' | 'balcony_tubes';
export type Stair = 'stair' | 'stair_jali' | 'stair_slit' | 'stair_fins';
export type Parapet = 'parapet' | 'parapet_rail' | 'parapet_jali' | 'parapet_deep';
export type Part = WindowPart | Balcony | Stair | Parapet | 'vent' | 'glazing' | 'grille' | 'door' | 'corridor' | 'sunshade' | 'ac_unit' | 'drainpipe' | 'water_tank' | 'fin';
/** `side` runs along the wall from its middle, `out` away from it; `wide` and `high` stretch the part. */
export interface Placed { part: Part; side: number; y: number; out: number; wide: number; high?: number; color?: string; glass?: string }
export interface Hole { x0: number; x1: number; y0: number; y1: number }
export interface Wall { frame: Frame; front: boolean; holes: Hole[]; parts: Placed[] }
/** A stair tower standing proud of the front wall. */
export interface Tower { side: number; w: number; face: number }

/** Openings the parts are modelled for. */
export const OPENING = {
  window: { w: 1.6, h: 1.5 }, tall: { w: 0.8, h: 1.9 }, punched: { w: 0.85, h: 2 }, grid: { w: 1.6, h: 1.5 }, vent: { w: 1.3, h: 0.75 },
  door: { w: 2.4, h: 2.7 }, corridor: { w: 2.7, h: 2.85 },
} as const;
export type Opening = keyof typeof OPENING;
const BALCONY = 3, STAIR = 3.4, CAP = 2, GAP = 0.38;
/** How far the wall stands above the roof. */
export const UPSTAND = 0.55;
/** Parts with panes that can be lit. */
export const GLAZED = new Set<Part>(['window', 'tall', 'punched', 'grid', 'vent', 'glazing', 'corridor', 'door', 'stair', 'stair_slit', 'stair_fins']);
const LIT = 0.4;
export const isStair = (part: Part) => part.startsWith('stair');

const chance = (...n: number[]) => { const s = Math.sin(n.reduce((sum, v, i) => sum + v * [12.9898, 78.233, 37.719][i]!, 1)) * 43758.5453; return s - Math.floor(s); };

/** The chase camera squeezes between the futsal cage and the walls round it, so nothing may stick out of those. */
const PITCH = AREAS.find((a) => a.kind === 'futsal')!.polygon, ALLEY = 9;
const besidePitch = (f: Frame) => [-0.5, -0.25, 0, 0.25, 0.5].some((t) => lineDistance(f.x + Math.cos(f.yaw) * f.len * t, f.z - Math.sin(f.yaw) * f.len * t, [...PITCH, PITCH[0]!]) < ALLEY);

/** The wall with the building's sign on it. */
export function frontOf(b: Building, frames = wallFrames(b)) {
  const near = (f: Frame) => Math.hypot(f.x - b.sign.x, f.z - b.sign.z);
  return b.front ?? frames.indexOf(frames.reduce((a, f) => (near(f) < near(a) ? f : a)));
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

/** Chooses parts for every wall from its length, the number of floors, which side is the front, and the building's design. */
export function planWalls(b: Building, towers: readonly Tower[]): Wall[] {
  const d = designOf(b), marks = marksOf(b), frames = wallFrames(b), hostel = b.kind === 'hostel' || b.kind === 'ladies';
  const front = frontOf(b, frames), landmark = b.front !== undefined;
  const longest = frames.reduce((a, f, i) => (i !== front && f.len > (frames[a]?.len ?? 0) ? i : a), -1);
  return frames.map((frame, n) => {
    const { len } = frame, isFront = n === front, clear = besidePitch(frame), mark = marks[n];
    const holes: Hole[] = [...(mark?.holes ?? [])], parts: Placed[] = [...(mark?.parts ?? [])], taken = [...(mark?.skip ?? [])];
    const put = (part: Part, side: number, y: number, wide = 1, out = 0, more?: Partial<Placed>) => parts.push({ part, side, y, out, wide, ...more });
    const cut = (part: Opening, side: number, y: number, wide = 1, glass?: string) => {
      const w = (OPENING[part].w * wide) / 2;
      holes.push({ x0: side - w, x1: side + w, y0: y, y1: y + OPENING[part].h });
      put(part, side, y, wide, 0, glass ? { glass } : undefined);
    };
    const free = (x0: number, x1: number, y0: number, y1: number) => !taken.some((t) => x0 < t.x1 + 0.2 && x1 > t.x0 - 0.2 && y0 < t.y1 + 0.1 && y1 > t.y0 - 0.1);
    /** False if a landmark needs the space. */
    const open = (part: Opening, side: number, y: number, wide = 1) => {
      const w = (OPENING[part].w * wide) / 2, fits = free(side - w, side + w, y, y + OPENING[part].h);
      if (fits) cut(part, side, y, wide);
      return fits;
    };
    for (const c of mark?.cuts ?? []) cut(c.part, c.side, c.y, c.wide, c.glass);
    // Coping all the way round, running just past each corner.
    const caps = Math.max(1, Math.round(len / CAP)), run = (len + 0.18) / caps;
    for (let i = 0; i < caps; i++) put(clear ? 'parapet' : d.parapet, (i + 0.5) * run - (len + 0.18) / 2, b.height + UPSTAND, run / CAP);
    if (len < 3) return { frame, front: isFront, holes, parts };

    const spine = !landmark && !hostel && n === longest || b.label === 'C-BLOCK' && n === longest;
    const own = isFront ? towers : spine ? [{ side: 0, w: STAIR + 0.4, face: 0 }] : [];
    for (const t of own) for (let f = 0; f < b.levels; f++) put(d.stair, t.side, f * FLOOR, (t.w - 0.4) / STAIR, t.face);
    // What is left between the towers is split into bays.
    const edges = [-len / 2, ...[...own].sort((p, q) => p.side - q.side).flatMap((t) => [t.side - t.w / 2, t.side + t.w / 2]), len / 2], bays: { side: number; w: number; i: number; last: boolean }[] = [];
    for (let k = 0; k < edges.length; k += 2) {
      const from = edges[k]!, room = edges[k + 1]! - from;
      if (room < 2.4) continue;
      const count = Math.max(1, Math.round(room / d.bay)), w = room / count;
      for (let i = 0; i < count; i++) bays.push({ side: from + (i + 0.5) * w, w, i, last: i === count - 1 });
    }
    const entrance = isFront && !landmark ? bays.reduce<(typeof bays)[0] | undefined>((a, q) => (!a || Math.abs(q.side) < Math.abs(a.side) - 0.01 ? q : a), undefined) : undefined;
    const size = OPENING[d.window], style = d.balcony;
    for (const bay of bays) {
      const { side, w, i, last } = bay;
      if (d.fins && !clear && i > 0) for (let f = 1; f < b.levels; f++) if (free(side - w / 2 - 0.1, side - w / 2 + 0.1, f * FLOOR, (f + 1) * FLOOR)) put('fin', side - w / 2, f * FLOOR);
      for (let f = 0; f < b.levels; f++) {
        const y = f * FLOOR;
        if (f === 0 && bay === entrance) { open('door', side, 0, Math.min(1, (w - 0.4) / OPENING.door.w)); continue; }
        // Recessed bays stay away from corners, where two of them would meet inside the building. Galleries run to the ends, but only on the front.
        const gallery = style?.pattern === 'gallery', inner = gallery ? isFront : isFront || (i > 0 && !last);
        if (style && f > 0 && inner && (style.pattern === 'stagger' ? (i + f) % 2 === 0 : style.pattern === 'stack' ? i % 2 === (isFront ? 0 : 1) : true)) {
          const fit = Math.min(gallery ? 1.35 : 1, (w - (gallery ? 0.6 : 0.05)) / BALCONY);
          if (open('corridor', side, y, fit)) { put(style.part, side, y, gallery ? w / BALCONY : fit, 0, style.color ? { color: style.color } : undefined); continue; }
        }
        if (d.every && i % d.every !== Math.min(1, d.every - 1)) continue;
        const wide = Math.min(1.25, ((d.group > 1 ? w * 0.82 - GAP * (d.group - 1) : w * 0.6) / d.group) / size.w), pitch = size.w * wide + GAP, sill = y + d.sill;
        let made = 0;
        for (let k = 0; k < d.group; k++) {
          const at = side + (k - (d.group - 1) / 2) * pitch;
          if (!open(d.window, at, sill, wide)) continue;
          made++;
          if (d.window === 'window' && (d.bars === 'all' || (d.bars === 'ground' && f === 0))) put('grille', at, sill, wide);
        }
        if (made < d.group || clear) continue;
        if (d.shade) put('sunshade', side, sill + size.h + 0.17, (pitch * d.group - GAP + 0.7) / 2.3);
        if (f > 0 && !(f === 1 && bay === entrance) && sill - y > 0.9 && chance(n, i, f) < d.ac) put('ac_unit', side - ((d.group - 1) / 2) * pitch, y + 0.18);
      }
    }
    if (len > 6 && !clear && free(len / 2 - 0.3, len / 2, 0, b.height)) for (let f = 0; f < b.levels; f++) put('drainpipe', len / 2 - 0.16, f * FLOOR);
    return { frame, front: isFront, holes, parts };
  });
}

/** The panes of one wall with the light on in the evening: two in every five neighbours along a floor, picked at random. */
export function lights(wall: number, parts: readonly Placed[]) {
  const panes = parts.filter((p) => GLAZED.has(p.part)).sort((a, b) => a.y - b.y || a.side - b.side), on = new Set<Placed>();
  for (let i = 0; i < panes.length; i += 5) {
    const five = panes.slice(i, i + 5).map((p) => ({ p, at: chance(wall, Math.round(p.side * 10), Math.round(p.y)) })).sort((a, b) => a.at - b.at);
    for (const { p } of five.slice(0, Math.round(five.length * LIT))) on.add(p);
  }
  return on;
}
