import type { CrowdLook, Person } from '@iter/shared';
import { WEAR } from '@iter/shared';
import { seated } from '../camp/sit.ts';
import { type Pose, STAND, gait } from '../players/pose.ts';

const { sin, max, min, PI } = Math, TAU = PI * 2;
/** Metres of ground in one turn of each walk, as gait() steps them. */
export const WALK = 1.3, HURRY = 2.6;
const bump = (k: number, a: number, b: number) => { const t = max(0, min(1, (k - a) / 0.06)) * max(0, min(1, (b - k) / 0.06)); return t * t * (3 - 2 * t); };

const book = (p: Pose): Pose => ({ ...p, armLx: -0.32 + p.armLx * 0.1, armLz: 0.12, armLy: -0.75, elbowL: 1.62 });
const phone = (p: Pose, k: number): Pose => ({ ...p, armRx: -0.62, armRz: -0.06, armRy: 0.42, elbowR: 1.62 + 0.03 * sin(k * TAU * 3), nod: p.nod + 0.36, look: p.look * 0.2 });
const plate = (p: Pose): Pose => ({ ...p, armRx: -0.62 + p.armRx * 0.08, armRz: -0.12, armRy: 0.2, elbowR: 1.02 });
/** The left hand goes from the plate to the mouth. */
const bite = (p: Pose, k: number): Pose => { const b = bump(k, 0.1, 0.62), up = bump(k, 0.28, 0.56); return { ...p, armLx: p.armLx + (-0.85 - 0.25 * up - p.armLx) * b, armLz: p.armLz * (1 - b) + 0.05 * b, armLy: (-1.05 + 0.45 * up) * b, elbowL: p.elbowL + (1.1 + 1.15 * up - p.elbowL) * b, nod: p.nod + 0.14 * b }; };
const gesture = (p: Pose, k: number): Pose => { const s = sin(k * TAU * 4) * (0.6 + 0.4 * sin(k * TAU)), on = 0.35 + 0.65 * bump(k, 0.05, 0.8); return { ...p, armRx: p.armRx - (0.5 + 0.2 * s) * on, elbowR: p.elbowR + (0.95 + 0.3 * s) * on, armRy: 0.2 * on, armLx: p.armLx - 0.3 * bump(k, 0.4, 0.75), elbowL: p.elbowL + 0.8 * bump(k, 0.4, 0.75), nod: p.nod + 0.05 * s, look: 0.18 * sin(k * TAU), twist: p.twist + 0.06 * s }; };
const stand = (k: number): Pose => { const b = sin(k * TAU * 2), s = sin(k * TAU); return { ...STAND, hipX: 0.02 * s, hipY: STAND.hipY + 0.003 * b, hipRoll: 0.03 * s, bend: 0.03 + 0.015 * b, tilt: -0.03 * s, look: 0.4 * bump(k, 0.55, 0.9), nod: 0.02 * b, elbowL: 0.3, elbowR: 0.3 }; };
const folded = (k: number): Pose => { const p = stand(k); return { ...p, armLx: -0.45, armRx: -0.45, armLy: -0.9, armRy: 0.9, elbowL: 1.62, elbowR: 1.62, cock: 0.07, nod: p.nod + 0.05 * bump(k, 0.2, 0.3) + 0.05 * bump(k, 0.32, 0.42) }; };
const sit = (k: number): Pose => { const p = seated(), b = sin(k * TAU * 2); return { ...p, bend: p.bend - 0.08 + 0.014 * b, look: 0.3 * sin(k * TAU), nod: p.nod + 0.02 * b }; };

interface Clip { frames: number; /** Seconds, or for a walk the metres, that one turn takes. */ turn: number; walks?: true; pose: (k: number) => Pose }
const walking = (speed: number, run: number, over = (p: Pose, _k: number) => p): Clip => ({ frames: 20, turn: (speed * TAU) / (4.5 + speed * 0.727), walks: true, pose: (k) => over(gait(k * TAU, speed, run), k) });
/** Everything a student who is not a player can be seen doing. Each clip ends where it starts. */
export const CLIPS = {
  walk: walking(WALK, 0), 'walk-loose': walking(WALK, 0, (p, k) => ({ ...p, armLx: p.armLx * 1.45, armRx: p.armRx * 1.45, twist: p.twist * 1.5, hipRoll: p.hipRoll * 1.6, bend: p.bend - 0.04, tilt: p.tilt + 0.035 * sin(k * TAU) })),
  'walk-slow': walking(WALK, 0, (p) => ({ ...p, armLx: p.armLx * 0.35, armRx: p.armRx * 0.35, armLz: 0.02, armRz: -0.02, elbowL: 0.75, elbowR: 0.75, bend: p.bend + 0.09, nod: p.nod + 0.1 })), 'walk-book': walking(WALK, 0, book), 'walk-phone': walking(WALK, 0, phone), 'walk-plate': walking(WALK, 0, plate), hurry: walking(HURRY, 0.35),
  stand: { frames: 14, turn: 9, pose: stand }, 'stand-book': { frames: 14, turn: 9, pose: (k) => book(stand(k)) }, folded: { frames: 14, turn: 8, pose: folded }, phone: { frames: 10, turn: 7, pose: (k) => phone(stand(k), k) },
  talk: { frames: 28, turn: 6, pose: (k) => gesture(stand(k), k) }, plate: { frames: 10, turn: 9, pose: (k) => plate(stand(k)) }, eat: { frames: 22, turn: 6.5, pose: (k) => bite(plate(stand(k)), k) },
  sit: { frames: 12, turn: 9, pose: sit }, 'sit-wave': { frames: 16, turn: 1.1, pose: (k) => { const s = sin(k * TAU), p = sit(k); return { ...p, look: 0.5, armRx: -1.5, armRz: -0.5 - 0.25 * s, elbowR: 1.0 - 0.35 * s }; } }, 'sit-phone': { frames: 10, turn: 8, pose: (k) => phone({ ...sit(k), look: 0 }, k) }, 'sit-talk': { frames: 28, turn: 6, pose: (k) => gesture({ ...sit(k), armRx: -0.35, elbowR: 0.6 }, k) }, 'sit-eat': { frames: 22, turn: 6.5, pose: (k) => bite(plate({ ...sit(k), bend: 0.08 }), k) },
} as const satisfies Record<string, Clip>;
export type ClipId = keyof typeof CLIPS;
export const clipOf = (id: ClipId): Clip => CLIPS[id];

export function clipFor(p: Person, { wear, style }: CrowdLook): ClipId {
  const books = !!(wear & WEAR.books);
  switch (p.doing) {
    case 'hurry': return p.food ? 'walk-plate' : 'hurry';
    case 'walk': return p.food ? 'walk-plate' : books ? 'walk-book' : style > 0.86 ? 'walk-phone' : style > 0.6 ? 'walk-slow' : style > 0.32 ? 'walk-loose' : 'walk';
    case 'wait': return p.food ? 'plate' : books ? 'stand-book' : style > 0.6 ? 'folded' : 'stand';
    case 'listen': return books ? 'stand-book' : style > 0.5 ? 'folded' : 'stand';
    default: return p.doing;
  }
}
/** Where in its clip someone is, 0 to 1. The same for everybody, so nobody's crowd is out of step with another's. */
export function phaseOf(p: Person, clip: ClipId, now: number): number {
  const c = clipOf(clip), t = now / 1000, k = (c.walks ? (t % 86_400) * p.speed : t % 86_400) / c.turn + ((p.id * 0.618034) % 1);
  return k - Math.floor(k);
}
