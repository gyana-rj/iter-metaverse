import { BLUFF_STRIDE, LEAP, bluffAt, leapAt } from '@iter/shared';
import { Matrix4, Quaternion, Vector3 } from 'three';

/** How the werewolf and the bear move. Pure, so that it can be tested. Every move says where the feet stand on the ground, and the legs are bent to reach it: a foot that is down cannot slide. */
export type Hunter = 'werewolf' | 'bear';
/** Where each joint is at rest, in the animal's own space: x to its left, y up, z ahead. Read from the model. */
export type Skeleton = Map<string, { at: Vector3; parent: string | undefined }>;
type V3 = readonly [x: number, y: number, z: number];
const LIMBS = ['hind_l', 'hind_r', 'fore_l', 'fore_r'] as const;
type Limb = (typeof LIMBS)[number];
/** The ball of a foot or the knuckles of a hand. */
interface Foot {
  x: number; y: number; z: number;
  /** Heel up. */ pitch: number; yaw: number; /** Slant of the toes or fingers. */ toes: number;
  /** 0 stands at x y z, 1 hangs from the shoulder with x y z added to how it hangs at rest. */ free: number; down: boolean;
}
/** What a move asks of the body at one moment. Turns as in gait.ts: x tips forward and down, y turns left. */
interface Want {
  /** Moves the hips: left, up, ahead. */ hips: V3; turns: Record<string, V3>; feet: Record<Limb, Foot>;
  /** Metres gone and way turned since the move began. */ travel: number; yaw: number;
}
export interface Stance { turns: Map<string, Quaternion>; hips: Vector3; travel: number; yaw: number; /** Which feet stand on the ground. */ down: Limb[] }
export interface Move { /** Seconds until it ends or begins again. */ long: number; loop: boolean; /** Metres a second, for those that go on for ever. */ speed: number }

const { sin, cos, min, max, floor, PI } = Math, TAU = 2 * PI;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, x: number) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A value that passes softly through [time, value] pairs. */
const keys = (t: number, ...k: (readonly [number, number])[]) => { for (let i = 1; i < k.length; i++) if (t <= k[i]![0]) return mix(k[i - 1]![1], k[i]![1], smooth(k[i - 1]![0], k[i]![0], t)); return k.at(-1)![1]; };

/** `at`: when each foot lands, as a share of a stride. `duty`: share of a stride it is down. `mid`: how far ahead of the body it passes on average. */
interface Gait { stride: number; duty: number; at: Record<Limb, number>; mid: readonly [hind: number, fore: number]; lift: readonly [number, number]; heel: readonly [number, number]; toe: number }
const STALK: Gait = { stride: 1.3, duty: 0.62, at: { hind_l: 0, hind_r: 0.5, fore_l: 0, fore_r: 0 }, mid: [0, 0], lift: [0.15, 0], heel: [0.7, 0], toe: 0.12 };
const BACK: Gait = { ...STALK, stride: -0.92, duty: 0.66, lift: [0.13, 0], heel: [0.25, 0], toe: -0.3 };
/** Wolves gallop: both back feet, a long leap, both front feet, and a short gathered one. */
const RUN: Gait = { stride: 3.3, duty: 0.24, at: { hind_l: 0, hind_r: 0.1, fore_l: 0.5, fore_r: 0.6 }, mid: [-0.32, 0.2], lift: [0.2, 0.24], heel: [0.8, 0.8], toe: 0.1 };
/** A bear walks both feet of one side almost together, which makes it roll. */
const WALK: Gait = { stride: 1.0, duty: 0.64, at: { hind_l: 0, fore_l: 0.2, hind_r: 0.5, fore_r: 0.7 }, mid: [-0.27, 0.41], lift: [0.08, 0.11], heel: [0.55, 0.5], toe: 0.22 };
const CHARGE: Gait = { stride: 2.5, duty: 0.26, at: { hind_l: 0, hind_r: 0.12, fore_l: 0.5, fore_r: 0.62 }, mid: [-0.24, 0.28], lift: [0.14, 0.18], heel: [0.8, 0.8], toe: 0.15 };
const BLUFF: Gait = { ...CHARGE, stride: BLUFF_STRIDE };

const MOVES = {
  werewolf: { idle: { long: 8.4, loop: true, speed: 0 }, sniff: { long: 4, loop: true, speed: 0 }, howl: { long: 5.4, loop: false, speed: 0 }, stalk: { long: STALK.stride / 1.1, loop: true, speed: 1.1 }, run: { long: RUN.stride / 8, loop: true, speed: 8 }, lunge: { long: 1.6, loop: false, speed: 0 }, flinch: { long: 1.5, loop: false, speed: 0 }, retreat: { long: 0.92, loop: true, speed: -1 } },
  bear: { idle: { long: 5, loop: true, speed: 0 }, walk: { long: 1, loop: true, speed: 1 }, sniff: { long: 4.4, loop: true, speed: 0 }, roar: { long: 6, loop: false, speed: 0 }, bluff: { long: 2.8, loop: false, speed: 0 }, charge: { long: CHARGE.stride / 6.5, loop: true, speed: 6.5 }, turn: { long: 2.8, loop: false, speed: 0 } },
} as const satisfies Record<Hunter, Record<string, Move>>;
export type MoveOf<H extends Hunter> = keyof (typeof MOVES)[H];
export type AnyMove = MoveOf<'werewolf'> | MoveOf<'bear'>;
export const movesOf = (h: Hunter) => MOVES[h] as Partial<Record<AnyMove, Move>>;

/** A foot of a gait after `phase` strides. `ends` lets it start and stop from standing: the first and last plants are then where the feet stand anyway. */
function pace(g: Gait, l: Limb, phase: number, rest: Vector3, ends?: { last: readonly [hind: number, fore: number]; far: number }): Foot {
  const fore = Number(isHand(l)), since = phase - g.at[l], n = floor(since), p = since - n;
  const plant = (k: number) => (ends && k + g.at[l] < 0.3 ? rest.z : ends && k >= ends.last[fore]! ? ends.far + rest.z : (k + g.at[l]) * g.stride + (g.stride * g.duty) / 2 + g.mid[fore]!);
  // Lifted no more than it moves, so that starting and stopping are quiet.
  const from = plant(n), to = plant(n + 1), go = min(1, Math.abs(to - from) / 0.3), foot = { x: rest.x, y: rest.y, yaw: 0, toes: 0, free: 0 };
  if (p < g.duty) { const k = p / g.duty; return { ...foot, z: from, pitch: go * g.heel[fore]! * smooth(0.55, 1, k) - (ends && n + g.at[l] < 0.3 ? 0 : g.toe * (1 - smooth(0, 0.22, k))), down: true }; }
  // Leaves the ground and meets it at rest, so nothing snaps.
  const k = ends && phase < g.at[l] ? max(0, phase / g.at[l]) : (p - g.duty) / (1 - g.duty), z = mix(from, to, smooth(0, 1, k));
  return { ...foot, y: rest.y + go * g.lift[fore]! * sin(PI * k) ** 1.2, z, pitch: mix(go * g.heel[fore]!, -g.toe, smooth(0, 0.85, k)), toes: go * 0.7 * sin(PI * k), down: false };
}
type Step = readonly [lift: number, land: number, x: number, z: number, yaw: number];
/** A foot that goes from one place to the next at set times. */
function steps(rest: Vector3, t: number, high: number, list: readonly Step[]): Foot {
  let x = rest.x, z = rest.z, yaw = 0;
  for (const [lift, land, tx, tz, turn] of list) {
    if (t <= lift) break;
    if (t < land) { const k = (t - lift) / (land - lift), s = smooth(0, 1, k); return { x: mix(x, tx, s), y: rest.y + high * sin(PI * k), z: mix(z, tz, s), yaw: mix(yaw, turn, s), pitch: 0.7 * sin(PI * min(1, k * 1.3)) * (1 - k), toes: 0.5 * sin(PI * k), free: 0, down: false }; }
    [x, z, yaw] = [tx, tz, turn];
  }
  return { x, y: rest.y, z, yaw, pitch: 0, toes: 0, free: 0, down: true };
}
/** Hanging from the shoulder. `x` goes outwards on either side. */
const hang = (l: Limb, x = 0, y = 0, z = 0, pitch = 0, toes = 0): Foot => ({ x: l.endsWith('l') ? x : -x, y, z, pitch, yaw: 0, toes, free: 1, down: false });
const each = (f: (l: Limb, side: 1 | -1) => Foot) => Object.fromEntries(LIMBS.map((l) => [l, f(l, l.endsWith('l') ? 1 : -1)])) as Record<Limb, Foot>;
/** The name of a joint: a is the shoulder or hip, d the ball of the foot. */
const part = (l: Limb, n: string) => `${l.slice(0, 4)}_${n}_${l.slice(5)}`;
const isHand = (l: Limb) => l.startsWith('fore');
/** Knuckles on the ground, with the fingers flat ahead of them. */
const KNUCKLE = 0.035, FLAT = -1.35;

const WEREWOLF: Record<MoveOf<'werewolf'>, (t: number, at: (l: Limb) => Vector3) => Want> = {
  idle(t, at) {
    const b = sin((TAU * t) / 4.2), s = sin((TAU * t) / 8.4), look = sin((TAU * t) / 8.4 + 0.6 * sin((TAU * t) / 8.4));
    return {
      travel: 0, yaw: 0, hips: [0.03 * s, -0.012 + 0.008 * b, 0],
      turns: { root: [0.01, 0, -0.025 * s], spine: [-0.015 * b, 0, 0.02 * s], chest: [-0.045 * b, 0.05 * look, 0.02 * s], neck: [0.03 * b, 0.12 * look, 0], neck_up: [0.02 * b, 0.12 * look, 0], head: [0.03 + 0.02 * b, 0.22 * look, 0.05 * look], jaw: [0.05 + 0.035 * b, 0, 0], ear_l: [0, 0.4 * max(0, sin(t * 1.5) - 0.8), 0], ear_r: [-0.3 * max(0, sin((TAU * t) / 4.2 + 2) - 0.85), 0, 0], tail: [0, 0.1 * s, 0], tail_tip: [0, 0.16 * sin((TAU * t) / 8.4 - 0.7), 0] },
      feet: each((l, k) => (isHand(l) ? hang(l, 0.01 + 0.008 * b, 0.01 * b, 0.02 * k * s, 0.05 * b, 0.08 + 0.1 * b) : steps(at(l), t, 0, []))),
    };
  },
  sniff(t, at) {
    const s = sin((TAU * t) / 4), burst = sin(TAU * 4 * t) * smooth(-0.2, 0.3, sin((TAU * t) / 2));
    return {
      travel: 0, yaw: 0, hips: [0.03 * s, -0.17, -0.05],
      turns: { root: [0.14, 0.05 * s, 0], spine: [0.26, 0.05 * s, 0], chest: [0.16 - 0.015 * burst, 0.1 * s, 0], neck: [0.32, 0.16 * s, 0], neck_up: [0.12 + 0.02 * burst, 0.16 * s, 0], head: [-0.42 + 0.045 * burst, 0.2 * s, 0.12 * s], jaw: [0.02, 0, 0], ear_l: [0.2, 0, 0], ear_r: [0.2, 0, 0], tail: [0.15, 0.08 * s, 0] },
      feet: each((l, k) => (isHand(l) ? hang(l, 0.05, 0.13 + 0.02 * k * s, 0.12 + 0.05 * k, -0.15, -0.35) : steps(at(l), t, 0, []))),
    };
  },
  howl(t, at) {
    const crouch = keys(t, [0, 0], [0.8, 1], [1.7, 0]), up = keys(t, [0.75, 0], [1.75, 1], [4.4, 1], [5.4, 0]), voice = keys(t, [1.3, 0], [1.8, 1], [4.0, 0.9], [4.5, 0]), shake = voice * sin(t * 43) * 0.007;
    return {
      travel: 0, yaw: 0, hips: [0, 0.03 * up - 0.17 * crouch, 0.05 * up - 0.03 * crouch],
      turns: { root: [0.1 * crouch - 0.1 * up, 0, 0], spine: [0.16 * crouch - 0.2 * up, 0, 0], chest: [0.08 * crouch - 0.17 * up + shake, 0, 0], neck: [0.2 * crouch - 0.22 * up, 0, 0], neck_up: [0.05 * crouch - 0.2 * up + shake, 0, 0], head: [-0.1 * crouch - 0.44 * up + 0.05 * sin(t * 1.9) * voice, 0.1 * sin(t * 1.3) * voice, 0], jaw: [0.5 * voice + shake * 2, 0, 0], ear_l: [-0.75 * up, 0, 0], ear_r: [-0.75 * up, 0, 0], tail: [0.2 * up, 0, 0] },
      feet: each((l) => (isHand(l) ? hang(l, 0.02 + 0.13 * up, 0.05 * crouch + 0.1 * up, 0.1 * crouch - 0.27 * up, 0.25 * up, -0.2 * crouch - 0.45 * up) : steps(at(l), t, 0, []))),
    };
  },
  stalk(t, at) {
    const travel = t * 1.1, f = travel / STALK.stride, c = cos(TAU * f), s = cos(TAU * (f - 0.31));
    return {
      // The body sinks as each foot takes the weight, and leans over the leg that carries it.
      travel, yaw: 0, hips: [0.05 * s, -0.15 - 0.032 * cos(2 * TAU * (f - 0.11)), -0.04 + 0.012 * sin(2 * TAU * f)],
      turns: { root: [0.1, -0.14 * c, -0.05 * s], spine: [0.17 + 0.02 * cos(2 * TAU * (f - 0.16)), 0.1 * c, 0.05 * s], chest: [0.12, 0.13 * c, 0.05 * s], neck: [-0.03, -0.04 * c, 0], neck_up: [-0.08, -0.03 * c, 0], head: [-0.22 - 0.02 * cos(2 * TAU * (f - 0.2)), -0.02 * c, 0], jaw: [0.07, 0, 0], ear_l: [0.2, 0, 0], ear_r: [0.2, 0, 0], tail: [0.12, 0.12 * c, 0], tail_tip: [0, 0.14 * cos(TAU * (f - 0.15)), 0] },
      feet: each((l, k) => (isHand(l) ? hang(l, 0.04, 0.09 + 0.02 * k * c, 0.13 - 0.13 * k * c, -0.1 + 0.12 * k * c, -0.3) : { ...pace(STALK, l, f, at(l)), x: at(l).x * 0.72 })),
    };
  },
  run(t, at) {
    const travel = t * 8, f = travel / RUN.stride, bend = cos(TAU * (f - 0.02)), up = cos(2 * TAU * (f - 0.4));
    return {
      travel, yaw: 0, hips: [0, -0.2 + 0.05 * up, -0.32],
      turns: { root: [0.86 - 0.17 * bend - 0.05 * sin(TAU * f), 0, 0.03 * sin(TAU * f)], spine: [0.1 + 0.27 * bend, 0, 0], chest: [0.05 + 0.1 * bend, 0, 0], neck: [-0.3 - 0.08 * bend, 0, 0], neck_up: [-0.26 - 0.06 * bend, 0, 0], head: [-0.32 - 0.05 * bend, 0, 0], jaw: [0.2 + 0.05 * bend, 0, 0], ear_l: [-0.7, 0, 0], ear_r: [-0.7, 0, 0], tail: [-0.05 + 0.25 * cos(TAU * (f - 0.2)), 0, 0], tail_tip: [0.2 * cos(TAU * (f - 0.35)), 0, 0] },
      feet: each((l) => { const p = pace(RUN, l, f, at(l)); return isHand(l) ? { ...p, x: at(l).x * 0.7, y: p.y - at(l).y + KNUCKLE, toes: p.down ? FLAT : FLAT + 1.1 * p.toes } : { ...p, x: at(l).x * 0.8 }; }),
    };
  },
  lunge(t, at) {
    const travel = leapAt(t), load = keys(t, [0, 0], [0.38, 1], [0.6, 0]), air = keys(t, [0.42, 0], [0.62, 1], [0.9, 0]), hit = keys(t, [0.78, 0], [0.98, 1], [1.6, 0]), reach = keys(t, [0.4, 0], [0.62, 1], [0.8, 1], [1.02, 0]);
    return {
      travel, yaw: 0, hips: [0, -0.33 * load + 0.1 * air - 0.32 * hit, -0.12 * load + 0.1 * air - 0.12 * hit],
      turns: { root: [0.24 * load + 0.3 * air + 0.22 * hit, 0, 0], spine: [0.22 * load - 0.12 * air + 0.25 * hit, 0.12 * hit, 0], chest: [0.12 * load - 0.15 * air + 0.2 * hit, 0.15 * hit, 0], neck: [0.1 * load - 0.1 * air - 0.1 * hit, 0, 0], neck_up: [-0.12 * load - 0.1 * air - 0.12 * hit, 0, 0], head: [-0.38 * load - 0.05 * air - 0.3 * hit, 0, 0], jaw: [keys(t, [0.3, 0.05], [0.6, 0.55], [0.86, 0.5], [0.94, 0.02], [1.6, 0.05]), 0, 0], ear_l: [-0.9 * max(load, air, hit), 0, 0], ear_r: [-0.9 * max(load, air, hit), 0, 0], tail: [0.4 * air - 0.2 * load, 0, 0] },
      feet: each((l, k) => (isHand(l) ? hang(l, 0.06 * load + 0.02 * reach, 0.14 * load + (0.82 + 0.06 * k) * reach + 0.12 * hit, -0.25 * load + 0.68 * reach + 0.42 * hit, -1.3 * reach - 0.4 * hit + 0.3 * load, -1.6 * reach + 0.2 * hit) : steps(at(l), t, 0.3, [k > 0 ? [0.42, 0.9, at(l).x, LEAP.metres - 0.05, 0] : [0.47, 0.98, at(l).x, LEAP.metres + 0.11, 0]]))),
    };
  },
  flinch(t, at) {
    const jolt = keys(t, [0, 0], [0.13, 1], [0.85, 0.85], [1.5, 0]), shake = jolt * sin(t * 37) * 0.012, travel = -0.34 * keys(t, [0.04, 0], [0.34, 0.75], [0.72, 1]);
    return {
      travel, yaw: 0, hips: [0.02 * jolt, -0.17 * jolt, -0.06 * jolt],
      turns: { root: [-0.04 * jolt, 0.2 * jolt, 0], spine: [0.1 * jolt, 0.22 * jolt, 0.06 * jolt], chest: [0.12 * jolt + shake, 0.24 * jolt, 0.08 * jolt], neck: [0.12 * jolt, 0.3 * jolt, 0], neck_up: [0.1 * jolt, 0.26 * jolt, 0], head: [0.26 * jolt + shake, 0.34 * jolt, 0.18 * jolt], jaw: [0.05 + 0.25 * keys(t, [0.05, 0], [0.2, 1], [0.7, 0]), 0, 0], ear_l: [-1.0 * jolt, 0, 0], ear_r: [-1.0 * jolt, 0, 0], tail: [-0.45 * jolt, 0, 0] },
      // Arms up between its eyes and the light.
      feet: each((l, k) => (isHand(l) ? hang(l, (k > 0 ? 0.02 : -0.2) * jolt, (k > 0 ? 0.8 : 0.98) * jolt + shake, (k > 0 ? 0.4 : 0.36) * jolt, -2.2 * jolt, -2.0 * jolt) : steps(at(l), t, 0.09, [k > 0 ? [0.46, 0.72, at(l).x, -0.34, 0] : [0.05, 0.3, at(l).x, -0.4, 0]]))),
    };
  },
  retreat(t, at) {
    const travel = -t, f = travel / BACK.stride, c = cos(TAU * f), s = cos(TAU * (f - 0.33));
    return {
      travel, yaw: 0, hips: [0.045 * s, -0.2 - 0.026 * cos(2 * TAU * (f - 0.1)), -0.06],
      turns: { root: [0.12, 0.1 * c, -0.04 * s], spine: [0.24, 0.12 - 0.08 * c, 0.03 * s], chest: [0.2, 0.14 - 0.08 * c, 0.03 * s], neck: [0.05, 0.1, 0], neck_up: [-0.1, -0.08, 0], head: [-0.28, -0.2 + 0.05 * c, -0.12], jaw: [0.13, 0, 0], ear_l: [-0.95, 0, 0], ear_r: [-0.95, 0, 0], tail: [-0.5, 0.06 * c, 0] },
      feet: each((l, k) => (isHand(l) ? (k > 0 ? hang(l, 0.05, 0.12, 0.1 - 0.06 * c, -0.1, -0.3) : hang(l, -0.12, 0.74 + 0.02 * c, 0.42, -1.9, -1.7)) : { ...pace(BACK, l, f, at(l)), x: at(l).x * 0.85 })),
    };
  },
};

const BEAR: Record<MoveOf<'bear'>, (t: number, at: (l: Limb) => Vector3) => Want> = {
  idle(t, at) {
    const b = sin((TAU * t) / 2.5), s = sin((TAU * t) / 5);
    return {
      travel: 0, yaw: 0, hips: [0.02 * s, 0.006 * b, 0],
      turns: { root: [0, 0, -0.02 * s], spine: [-0.01 * b, 0, 0], chest: [-0.015 * b, 0.03 * s, 0.02 * s], neck: [0.12 + 0.02 * b, 0.1 * s, 0], neck_up: [0.05, 0.08 * s, 0], head: [0.03, 0.1 * s, 0.05 * s], jaw: [0.03 + 0.03 * b, 0, 0], ear_l: [0, 0.3 * max(0, sin((TAU * t) / 2.5) - 0.8), 0] },
      feet: each((l) => steps(at(l), t, 0, [])),
    };
  },
  walk(t, at) {
    const f = t, c = cos(TAU * f), s = sin(TAU * f), roll = cos(TAU * (f - 0.33));
    return {
      travel: t, yaw: 0, hips: [0.035 * roll, -0.02 - 0.014 * cos(2 * TAU * (f - 0.1)), 0],
      turns: { root: [0.01 * cos(2 * TAU * (f - 0.1)), -0.07 * c, -0.055 * roll], spine: [0, 0.06 * c, 0.02 * roll], chest: [0.02 * cos(2 * TAU * (f - 0.3)), 0.06 * cos(TAU * (f - 0.2)), -0.045 * cos(TAU * (f - 0.5))], neck: [0.22 + 0.03 * cos(2 * TAU * (f - 0.3)), 0.07 * s, 0], neck_up: [0.12, 0.06 * s, 0], head: [-0.06 + 0.04 * cos(2 * TAU * (f - 0.4)), 0.06 * s, 0.06 * s], jaw: [0.05, 0, 0], tail: [0, 0.1 * c, 0] },
      // Front paws turn in, and slap down flat.
      feet: each((l, k) => ({ ...pace(WALK, l, f, at(l)), x: at(l).x * 0.86, yaw: (isHand(l) ? -0.3 : 0.08) * k })),
    };
  },
  sniff(t, at) {
    const s = sin((TAU * t) / 4.4), burst = sin(TAU * 5 * t) * smooth(-0.1, 0.4, sin((TAU * t) / 2.2));
    return {
      travel: 0, yaw: 0, hips: [0.02 * s, -0.03, 0.02],
      turns: { root: [0.06, 0, 0], spine: [0.05, 0.03 * s, 0], chest: [0.1, 0.06 * s, 0], neck: [0.34, 0.14 * s, 0], neck_up: [0.22 + 0.02 * burst, 0.16 * s, 0], head: [-0.12 + 0.05 * burst, 0.2 * s, 0.08 * s], jaw: [0.05 + 0.04 * max(0, burst), 0, 0], ear_l: [0.15, 0, 0], ear_r: [0.15, 0, 0] },
      feet: each((l) => steps(at(l), t, 0, [])),
    };
  },
  roar(t, at) {
    const sit = keys(t, [0, 0], [0.4, 1], [1.0, 0]), up = keys(t, [0.35, 0], [1.45, 1], [4.6, 1], [5.35, 0]), voice = keys(t, [1.5, 0], [1.9, 1], [3.7, 0.9], [4.2, 0]), thud = keys(t, [5.22, 0], [5.4, 1], [6, 0]), shake = voice * sin(t * 39) * 0.012, sway = up * sin(t * 1.7);
    return {
      travel: 0, yaw: 0, hips: [0.02 * sway, 0.045 * up - 0.06 * sit - 0.07 * thud, 0.05 * up - 0.07 * sit],
      turns: { root: [-1.12 * up - 0.06 * sit + 0.05 * thud, 0, 0.03 * sway], spine: [-0.13 * up, 0.04 * sway, 0], chest: [-0.1 * up + shake + 0.06 * thud, 0.05 * sway, 0], neck: [0.36 * up - 0.1 * voice + 0.12 * thud, 0.05 * sway, 0], neck_up: [0.34 * up - 0.06 * voice + shake, 0, 0], head: [0.5 * up - 0.12 * voice, 0.16 * voice * sin(t * 5.2), 0.08 * voice * sin(t * 5.2 + 1)], jaw: [0.03 + 0.55 * voice + shake, 0, 0], ear_l: [-0.5 * voice, 0, 0], ear_r: [-0.5 * voice, 0, 0] },
      feet: each((l, k) => {
        const f = steps(at(l), t, 0, []);
        if (!isHand(l)) return f;
        const free = keys(t, [0.42 + 0.06 * k, 0], [0.95 + 0.06 * k, 1], [4.7, 1], [5.26 - 0.03 * k, 0]);
        // Off the ground the paws hang bent in front of the chest, and spread as it roars.
        return { ...f, x: mix(f.x, (0.02 + 0.09 * voice) * k, free), y: mix(f.y, 0.2 + 0.1 * voice + 0.02 * k * sway, free), z: mix(f.z, 0.2 + 0.05 * voice, free), pitch: 0.5 * free - 0.5 * voice, toes: 0.6 * free - 0.5 * voice, free, down: free === 0 };
      }),
    };
  },
  bluff(t, at) {
    // Two and a half bounds, then all its weight on the front paws; it stands, blows and glares.
    const p = max(0, min(1, (t - 0.25) / 1.1)), f = p < 1 ? 2 * p ** 1.35 : min(3.4, 2 + (t - 1.35) * 2.2), far = BLUFF.stride * 2.38, travel = bluffAt(t);
    const load = keys(t, [0, 0], [0.24, 1], [0.5, 0]), go = keys(t, [0.25, 0], [0.55, 1], [1.4, 1], [1.8, 0]), stop = keys(t, [1.38, 0], [1.68, 1], [2.1, 0.35], [2.8, 0]), huff = keys(t, [1.75, 0], [1.9, 1], [2.2, 0]) + keys(t, [2.25, 0], [2.38, 0.7], [2.65, 0]), bend = go * cos(TAU * (f - 0.04));
    return {
      travel, yaw: 0, hips: [0, -0.06 * load - 0.05 * go - 0.085 * stop + 0.035 * go * cos(2 * TAU * (f - 0.42)), -0.07 * load - 0.06 * stop],
      turns: { root: [-0.05 * load - 0.13 * bend + 0.13 * stop, 0, 0], spine: [0.2 * bend, 0, 0], chest: [0.08 * bend + 0.05 * stop, 0, 0], neck: [0.14 - 0.06 * bend - 0.1 * stop, 0, 0], neck_up: [0.05 - 0.05 * bend, 0, 0], head: [-0.05 * bend - 0.06 * stop + 0.05 * huff, 0, 0], jaw: [0.05 + 0.12 * go + 0.3 * huff, 0, 0], ear_l: [-0.5 * max(go, stop), 0, 0], ear_r: [-0.5 * max(go, stop), 0, 0] },
      feet: each((l) => pace(BLUFF, l, f, at(l), { last: [3, 2], far })),
    };
  },
  charge(t, at) {
    const travel = t * 6.5, f = travel / CHARGE.stride, bend = cos(TAU * (f - 0.04));
    return {
      travel, yaw: 0, hips: [0, -0.075 + 0.045 * cos(2 * TAU * (f - 0.42)), -0.02],
      turns: { root: [-0.17 * bend - 0.05 * sin(TAU * f), 0, 0.02 * sin(TAU * f)], spine: [0.26 * bend, 0, 0], chest: [0.12 * bend, 0, 0], neck: [0.16 - 0.09 * bend, 0, 0], neck_up: [0.04 - 0.06 * bend, 0, 0], head: [-0.14 - 0.06 * bend, 0, 0], jaw: [0.16 + 0.06 * bend, 0, 0], ear_l: [-0.7, 0, 0], ear_r: [-0.7, 0, 0], tail: [0.3 * bend, 0, 0] },
      feet: each((l) => ({ ...pace(CHARGE, l, f, at(l)), x: at(l).x * 0.9 })),
    };
  },
  turn(t, at) {
    // The head goes first, then the feet one after the other, three times round.
    const yaw = PI * smooth(0.2, 2.45, t), lead = keys(t, [0, 0], [0.4, 1], [1.7, 1], [2.6, 0]), order: Record<Limb, number> = { fore_l: 0, hind_r: 1, fore_r: 2, hind_l: 3 }, beat = sin((TAU * (t - 0.12)) / 0.37);
    return {
      travel: 0, yaw, hips: [0.02 * lead * beat, -0.06 * lead, 0],
      turns: { root: [0, -0.12 * lead, 0.03 * lead * beat], spine: [0, 0.16 * lead, 0], chest: [0, 0.2 * lead, 0.03 * lead], neck: [0.14 * lead, 0.28 * lead, 0], neck_up: [0.05, 0.24 * lead, 0], head: [0, 0.28 * lead, 0.1 * lead], jaw: [0.05, 0, 0], ear_l: [-0.3 * lead, 0, 0], ear_r: [-0.3 * lead, 0, 0] },
      feet: each((l) => {
        const r = at(l);
        return steps(r, t, 0.09, [1, 2, 3].map((n) => { const a = (PI * n) / 3, lift = 0.12 + 0.74 * (n - 1) + 0.185 * order[l]; return [lift, lift + 0.3, r.x * cos(a) + r.z * sin(a), -r.x * sin(a) + r.z * cos(a), a] as const; }));
      }),
    };
  },
};

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const euler = ([x, y, z]: V3) => new Quaternion().setFromAxisAngle(Y, y).multiply(new Quaternion().setFromAxisAngle(X, x)).multiply(new Quaternion().setFromAxisAngle(Z, z));
const facing = (dir: Vector3, pole: Vector3) => { const a = dir.clone().normalize(), b = pole.clone().addScaledVector(a, -pole.dot(a)).normalize(); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(a, b, a.clone().cross(b))); };
const SPINE = ['root', 'spine', 'chest', 'neck', 'neck_up', 'head', 'jaw', 'ear_l', 'ear_r', 'tail', 'tail_tip'];

/** The whole skeleton `t` seconds into a move. */
export function stance(h: Hunter, move: AnyMove, t: number, bones: Skeleton): Stance {
  const spec = movesOf(h)[move]!, rest = (b: string) => bones.get(b)!.at, want = (h === 'bear' ? BEAR[move as MoveOf<'bear'>] : WEREWOLF[move as MoveOf<'werewolf'>])(spec.loop ? t : min(t, spec.long), (l) => rest(part(l, 'd')));
  const turns = new Map<string, Quaternion>(), world = new Map<string, Quaternion>(), at = new Map<string, Vector3>(), hips = new Vector3(...want.hips);
  const joint = (b: string) => { const { parent } = bones.get(b)!; return parent ? rest(b).clone().sub(rest(parent)).applyQuaternion(world.get(parent)!).add(at.get(parent)!) : rest(b).clone().add(hips); };
  for (const b of SPINE) {
    if (!bones.has(b)) continue;
    const own = euler(want.turns[b] ?? [0, 0, 0]), { parent } = bones.get(b)!;
    turns.set(b, own);
    at.set(b, joint(b));
    world.set(b, parent ? world.get(parent)!.clone().multiply(own) : own);
  }
  for (const l of LIMBS) {
    const f = want.feet[l], [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => rest(part(l, n))) as [Vector3, Vector3, Vector3, Vector3], hand = isHand(l), side = l.endsWith('l') ? 1 : -1, up = bones.get(part(l, 'a'))!.parent!;
    const from = joint(part(l, 'a')), one = b.distanceTo(a), two = c.distanceTo(b), heading = new Quaternion().setFromAxisAngle(Y, f.yaw - want.yaw);
    // From the ground where the move began to the body as it is now.
    const stand = new Vector3(f.x, f.y, f.z - want.travel).applyAxisAngle(Y, -want.yaw), ball = from.clone().add(d).sub(a).add(new Vector3(f.x, f.y, f.z)).lerp(stand, 1 - f.free);
    const ankle = (raise: number) => c.clone().sub(d).applyAxisAngle(X, f.pitch + raise).applyQuaternion(heading).add(ball), most = (one + two) * 0.997;
    // A foot too far away is reached by tipping it, heel up or heel down, whichever takes less.
    const short = (r: number) => ankle(r).distanceTo(from) > most;
    let raise = 0;
    if (short(0)) for (let i = 1; i <= 26; i++) {
      const side = [1, -1].find((k) => !short(k * i * 0.05));
      if (!side && i < 26) continue;
      let lo = (i - 1) * 0.05, hi = i * 0.05;
      for (let n = 0; n < 12; n++) { const m = (lo + hi) / 2; if (short((side ?? 1) * m)) lo = m; else hi = m; }
      raise = (side ?? 1) * hi;
      break;
    }
    const to = ankle(raise), way = to.clone().sub(from), far = max(Math.abs(one - two) * 1.02, min(most, way.length())), u = way.normalize();
    const pole = (hand ? new Vector3(0.35 * side, -0.4, -1) : new Vector3(0.18 * side, 0, 1)).applyQuaternion(heading), bow = pole.clone().addScaledVector(u, -pole.dot(u)).normalize();
    const along = (one * one - two * two + far * far) / (2 * far), knee = from.clone().addScaledVector(u, along).addScaledVector(bow, Math.sqrt(max(0, one * one - along * along)));
    const line = c.clone().sub(a).normalize(), was = b.clone().sub(a), rested = was.clone().addScaledVector(line, -was.dot(line)), end = from.clone().addScaledVector(u, far);
    const q = [facing(knee.clone().sub(from), bow).multiply(facing(was, rested).invert()), facing(end.clone().sub(knee), bow).multiply(facing(c.clone().sub(b), rested).invert())];
    q.push(heading.clone().multiply(new Quaternion().setFromAxisAngle(X, f.pitch + raise)));
    q.push(heading.clone().multiply(new Quaternion().setFromAxisAngle(X, f.down && !hand ? min(0, f.pitch) : f.toes + (f.down || hand ? 0 : f.pitch * 0.5))));
    let before = world.get(up)!;
    ['a', 'b', 'c', 'd'].forEach((n, i) => { turns.set(part(l, n), before.clone().invert().multiply(q[i]!)); before = q[i]!; });
  }
  return { turns, hips, travel: want.travel, yaw: want.yaw, down: LIMBS.filter((l) => want.feet[l].down) };
}
