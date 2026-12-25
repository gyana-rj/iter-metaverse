import type { ShopId } from '@iter/shared';
import type { Pose } from '../players/pose.ts';

export interface Keeper { u: number; out: number; skin: string; brow?: string; cloth: string; jeans: string; second?: string; pieces: readonly string[]; size: readonly [wide: number, tall: number] }
/** Who works where: `u` and `out` as in packages/shared/src/shops.ts. Clothes come from assets/blender/keepers.py. */
export const KEEPERS: Record<ShopId, Keeper> = {
  dahi: { u: 1.07, out: -1.56, skin: '#74442c', brow: '#8b8781', cloth: '#ece8dc', jeans: '#5c6f7d', second: '#b8332a', pieces: ['vest', 'gamcha', 'hair_old', 'moustache'], size: [1.05, 0.98] },
  momos: { u: -0.02, out: -1.27, skin: '#bd8459', cloth: '#7d2f52', jeans: '#3b3a3d', second: '#efe3c8', pieces: ['kurta', 'apron', 'hair_long'], size: [1.03, 0.95] },
  books: { u: 1.2, out: -1.24, skin: '#9c6340', cloth: '#3f6f9f', jeans: '#3a4050', pieces: ['tee', 'hair_short', 'glasses'], size: [0.96, 1.02] },
  gayatri: { u: -0.22, out: -1.02, skin: '#8a5638', cloth: '#2f8f7a', jeans: '#e9dcc0', second: '#f0a52a', pieces: ['kurta', 'dupatta', 'hair_wavy'], size: [1, 0.96] },
};

const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Up between a and b, down between c and d. */
const during = (t: number, a: number, b: number, c: number, d: number) => ease(a, b, t) * (1 - ease(c, d, t));
export interface Work { pose: Partial<Pose>; /** 0 to 1: the saw's push, how far the lid is up, the sheet on its way in, or the bag being filled. */ k: number }

/** What a keeper does with their hands, `t` in seconds. */
export const WORK: Record<ShopId, (t: number) => Work> = {
  // Saws in bouts, then looks at the cut.
  dahi: (t) => {
    const on = during(t % 9, 0, 0.6, 7, 7.7), s = on * Math.sin(t * 5.2), k = 0.5 + 0.5 * s;
    return { k, pose: { bend: 0.34 + 0.07 * s, twist: 0.10 * s, nod: 0.30 + 0.1 * (1 - on), armRx: -0.42 - 0.36 * k, armRz: -0.08, armRy: 0, elbowR: 1.10 - 0.62 * k, armLx: -0.86 + 0.05 * s, armLz: 0.10, armLy: 0.25, elbowL: 0.45 - 0.08 * s, footLz: 0.26, footRz: -0.08 } };
  },
  // Lifts the lid, looks in, puts it back, and wipes hands.
  momos: (t) => {
    const s = t % 7.5, reach = during(s, 0.2, 1, 5, 5.8), k = during(s, 1, 1.7, 4, 5), wipe = during(s, 5.9, 6.3, 7, 7.4) * Math.sin(t * 9);
    return { k, pose: { bend: 0.10 + 0.10 * reach, nod: 0.12 + 0.22 * k, look: -0.25 * reach, armRx: -0.2 - 1.22 * reach - 0.42 * k, armRz: -0.16 - 0.10 * k, armRy: 0.05, elbowR: 0.9 - 0.52 * reach + 0.2 * k, armLx: -0.45 - 0.25 * k + 0.08 * wipe, armLz: 0.12, armLy: 0.35, elbowL: 1.25 + 0.15 * wipe } };
  },
  // Feeds sheet after sheet, and reads each one on the way.
  books: (t) => {
    const s = (t % 2.6) / 2.6, k = during(s, 0.3, 0.62, 0.72, 0.98);
    return { k, pose: { bend: 0.12 + 0.12 * k, nod: 0.34 - 0.08 * k, look: 0.22 - 0.22 * k, twist: 0.14 - 0.22 * k, armRx: -0.55 - 0.45 * k, armRz: -0.02, armRy: 0.5 - 0.4 * k, elbowR: 1.35 - 0.62 * k, armLx: -0.62, armLz: 0.04, armLy: 0.3, elbowL: 1.15 - 0.1 * k } };
  },
  // Puts things into a paper bag, then folds the top.
  gayatri: (t) => {
    const s = (t % 3.2) / 3.2, k = during(s, 0.15, 0.42, 0.6, 0.9), fold = Math.sin(t * 2.1);
    return { k, pose: { bend: 0.20, nod: 0.34 + 0.05 * fold, look: -0.12 + 0.2 * k, twist: -0.12 + 0.24 * k, armRx: -0.52 - 0.30 * k, armRz: -0.32 + 0.38 * k, armRy: 0.25, elbowR: 1.15 - 0.15 * k, armLx: -0.72, armLz: 0.02, armLy: 0.42, elbowL: 0.92 + 0.06 * fold } };
  },
};
