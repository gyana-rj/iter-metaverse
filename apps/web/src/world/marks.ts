import type { Building } from '@iter/shared';
import { FLOOR } from './facades.ts';
import { wallFrames } from './geo.ts';
import type { Hole, Opening, Placed } from './kitPlan.ts';

/** What a landmark does to one of its walls: openings of its own, parts of its own, and stretches the plan must leave alone. The rest of its features are in LandmarkDetails.tsx. */
export interface Mark { cuts: { part: Opening; side: number; y: number; wide?: number; glass?: string }[]; holes: Hole[]; skip: Hole[]; parts: Placed[] }

const TOP = 99, NAVY = '#4d6f96';
const mark = (m: Partial<Mark>): Mark => ({ cuts: [], holes: [], skip: [], parts: [], ...m });
const area = (x0: number, x1: number, y0 = 0, y1 = TOP): Hole => ({ x0, x1, y0, y1 });
/** Curtain wall of `cols` x `rows` kit panels, `w` x `h` metres, from `y` up. */
const curtain = (w: number, h: number, side: number, y: number, out: number, cols: number, rows: number, color: string, glass: string): Placed[] =>
  Array.from({ length: cols * rows }, (_, i) => ({ part: 'glazing', side: side + ((i % cols) + 0.5 - cols / 2) * (w / cols), y: y + Math.floor(i / cols) * (h / rows), out, wide: w / cols / 1.6, high: h / rows / FLOOR, color, glass }));

export function marksOf(b: Building): Record<number, Mark> {
  const H = b.height, front = b.front ?? -1, floors = Array.from({ length: b.levels - 1 }, (_, i) => i + 1);
  switch (b.label) {
    case 'ADMIN BLOCK': {
      // Tall glazing in pairs, a white panel with small windows between them.
      const pairs = (sides: number[]) => mark({
        skip: sides.map((s) => area(s - 2.6, s + 2.6, 0, 7.3)),
        parts: sides.flatMap((s) => [-1.75, 1.75].flatMap((k) => curtain(1.3, 6.4, s + k, 0.5, 0.18, 1, 2, '#f3f4f6', NAVY)).concat(curtain(1.7, 1.5, s, 0.95, 0.18, 1, 1, '#f3f4f6', NAVY))),
      });
      return { [front]: mark({ skip: [area(-4.9, 4.9, 0, 7.4)], holes: [area(-2.5, 2.5, 0.12, 5.1)] }), 3: pairs([-7, 0, 7]), 4: pairs([-3.4, 3.4]), 8: pairs([0]) };
    }
    case 'BANSURI GURU AUDITORIUM':
      return {
        [front]: mark({ skip: [area(-TOP, TOP)], parts: [
          ...curtain(4.2, 8.6, -1.9, 4.4, 0.14, 3, 3, '#dfe9ee', '#25b3ee'),
          ...[0, 1, 2, 3].flatMap((k) => curtain(0.95, 1.15, -6.2, 1.6 + k * FLOOR, 0.68, 1, 1, '#eef0ee', '#a9c0d4')),
          ...curtain(3.6, 2.6, 0, 0.1, 0.2, 2, 1, '#eef0ee', '#6d7f8c'),
          ...curtain(2.4, 1.9, 5.6, 0.95, 0.18, 2, 1, '#eef0ee', '#a9c0d4'),
        ] }),
        10: mark({ skip: [area(-TOP, TOP)], parts: curtain(2.6, 2.2, 1.4, 0.7, 0.18, 2, 1, '#eef0ee', '#a9c0d4') }),
      };
    case 'DATA SCIENCE': {
      const bay = (w: number, cols: number) => mark({ skip: [area(-2, 2, 0, 3.7), area(-TOP, TOP, 3.6)], parts: curtain(w, 1.7, 0, H - 2.15, 0.48, cols, 1, '#eef1f2', '#3fb8b0') });
      return { [front]: bay(11.6, 7), 0: bay(1.6, 1), 2: bay(1.5, 1), 3: mark({ skip: [area(-2.9, 2.9, 0, 4.1)] }) };
    }
    case 'C-BLOCK':
      return { [front]: mark({ skip: [area(-6.4, 6.4, 0, 3.6)] }) };
    case 'S-BLOCK':
      return Object.fromEntries(wallFrames(b).map(({ len }, i) => [i, mark({
        skip: [area(-TOP, TOP, 0, 4.6)],
        // One AC unit after another along the ledge over the parking.
        parts: Array.from({ length: Math.floor((len - 2) / 1.7) }, (_, k): Placed => ({ part: 'ac_unit', side: 1.5 + k * 1.7 - len / 2, y: FLOOR + 0.22, out: 0.02, wide: 1 })),
      })]));
    case 'CENTRAL LIBRARY':
      return {
        // The portal is cut into the building, with its glass set back; the front door sits on top of the steps.
        [front]: mark({ skip: [area(-2.5, 8.5)], holes: [area(-0.4, 6.4, 0, 9.6)], parts: curtain(6.8, 8.4, 3, 1.2, -2.6, 2, 1, '#e9edf0', '#92b5c4') }),
        2: mark({ skip: [area(-7.8, 7.8, 0, 8.2)], parts: curtain(14.6, 7.2, 0, 0.6, 0.14, 6, 2, '#14263a', '#256f9e') }),
        5: mark({ skip: [area(-2.4, 2.4)], parts: curtain(3.3, H, 0, 0.2, 1.2, 2, 5, '#1e70b8', '#58b0dc').concat(floors.flatMap((f) => [-4, 4].map((side): Placed => ({ part: 'balcony_tubes', side, y: f * FLOOR, out: 0, wide: 1 })))), cuts: floors.flatMap((f) => [-4, 4].map((side) => ({ part: 'corridor' as const, side, y: f * FLOOR }))) }),
      };
    case 'E-BLOCK': {
      const pilasters = [-22.6, -9, 3, 23.4].map((s) => area(s - 0.95, s + 0.95));
      return {
        [front]: mark({
          skip: [...pilasters, area(4.6, 22.6, 0, 4.9), area(-0.8, 2.8, 6.9, 10.3), area(-5.6, -0.4, 4, 5.4), area(17, 22.3, 3.6)],
          holes: [area(4.7, 22.3, 1.25, 4.25)],
          // The gallery below is taller than a floor, so the first balcony only has a window.
          cuts: floors.map((f) => (f === 1 ? { part: 'window', side: 19.6, y: 5.2, wide: 1.8 } : { part: 'corridor', side: 19.6, y: f * FLOOR, wide: 1.6 })),
        }),
        1: mark({ skip: [area(-2.6, 2.6)] }), 3: mark({ skip: [area(-2.6, 2.6)] }),
        // Left as seen from OYO Garden: the finned bay. Right: wide teal windows between white ledges.
        2: mark({
          skip: [...pilasters, area(-22.5, -9.1), area(4, 22.4)],
          parts: curtain(11.6, 6.6, -15.8, 5.7, 0.72, 7, 2, '#c3c9d6', '#4f9fba'),
          cuts: [0, ...floors].flatMap((f) => [5.8, 9.5, 13.2, 16.9, 20.6].map((side) => ({ part: 'window' as const, side, y: f * FLOOR + 1.05, wide: 1.2, glass: '#5fb0c4' }))),
        }),
      };
    }
    default: return {};
  }
}
