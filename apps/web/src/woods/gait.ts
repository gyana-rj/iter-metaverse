/** How the four-legged animals of the woods move. Pure, so that it can be tested. Angles turn about the animal's own axes: x tips forward and down, y turns left, and a leg that hangs down swings back as x grows. */
export type Turn = readonly [x: number, y: number, z: number];
export type Pose = Record<string, Turn>;
export interface Frame {
  /** Whole strides so far; see `stride`. */ phase: number;
  /** 0 standing, 1 walking or trotting, 2 running, and anything between. */ pace: number;
  /** 0 head up, 1 grazing. */ graze: number;
  /** Way the head has turned from straight ahead. */ look: number;
  /** 0 calm, 1 alarmed: head high, ears forward. */ alarm: number;
  t: number; seed: number;
}
export interface Build {
  /** Hip to ground, and shoulder to ground. */ hind: number; fore: number;
  /** Half the angle a leg swings through at a walk and at a run. */ swing: readonly [number, number];
  /** Share of a stride that a foot is on the ground. */ duty: readonly [number, number];
  /** When each foot lands, as a share of a stride: back left, front left, back right, front right. */ walk: readonly number[]; run: readonly number[];
}
/** A deer walks in four beats and bounds away with its back feet together. A fox trots: opposite feet together. */
export const DEER: Build = { hind: 0.74, fore: 0.66, swing: [0.36, 0.62], duty: [0.62, 0.3], walk: [0, 0.25, 0.5, 0.75], run: [0, 0.5, 0.08, 0.6] };
export const FOX: Build = { hind: 0.24, fore: 0.21, swing: [0.55, 0.75], duty: [0.28, 0.16], walk: [0, 0.5, 0.5, 0], run: [0, 0.48, 0.1, 0.6] };

const { sin, cos, max, min, abs, PI } = Math;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const fract = (n: number) => n - Math.floor(n);
/** Metres in one whole stride. While a foot is down it must move back exactly as fast as the body moves on. */
export const stride = (b: Build, pace: number) => { const run = max(0, pace - 1); return (2 * b.hind * sin(mix(b.swing[0], b.swing[1], run))) / mix(b.duty[0], b.duty[1], run); };

/** Swing of a leg, 1 fully back and -1 fully forward, and how far the foot is lifted. */
export function foot(at: number, duty: number) {
  const p = fract(at);
  if (p < duty) return { swing: (p / duty) * 2 - 1, lift: 0 };
  const k = (p - duty) / (1 - duty);
  return { swing: cos(k * PI), lift: sin(k * PI) };
}
export function pose(b: Build, { phase, pace, graze, look, alarm, t, seed }: Frame): Pose {
  const go = min(1, pace), run = max(0, pace - 1), duty = mix(b.duty[0], b.duty[1], run), swing = mix(b.swing[0], b.swing[1], run) * go, out: Pose = {};
  const legs = ['hind_l', 'fore_l', 'hind_r', 'fore_r'].map((leg, i) => ({ leg, ...foot(phase + mix(b.walk[i]!, b.run[i]!, run), duty) }));
  // Running, the back bends and stretches once a stride.
  const flex = run * sin(phase * 2 * PI) * 0.2, breath = sin(t * 1.7 + seed) * 0.012 * (1 - go);
  for (const { leg, swing: s, lift } of legs) {
    const [end, side] = leg.split('_') as ['hind' | 'fore', string], up = lift * go * (1 + 0.5 * run), a = s * (end === 'fore' ? Math.asin(min(1, (sin(swing) * b.hind) / b.fore)) : swing);
    const part = (n: string, x: number) => { out[`${end}_${n}_${side}`] = [x, 0, 0]; };
    // Joints fold only while the foot is in the air. The front leg takes a wider stance to reach the ground with the mouth.
    if (end === 'fore') { part('a', a - 0.35 * up - (side === 'l' ? 0.22 : -0.1) * graze - flex); part('b', -0.5 * up); part('c', 1.35 * up); part('d', 0.5 * up); }
    else { part('a', a - 0.45 * up + flex); part('b', 0.85 * up); part('c', -0.75 * up); part('d', 0.7 * up); }
  }
  const nibble = graze * sin(t * 5 + seed) * 0.05 * (sin(t * 0.6 + seed) > -0.3 ? 1 : 0), nod = go * sin(phase * 4 * PI) * 0.035;
  out.root = [flex * 0.5 + breath, 0, 0];
  out.spine = [-flex + breath, 0, 0];
  out.chest = [-flex * 0.8 + 0.16 * graze, 0, 0];
  const reach = run * 0.32 - alarm * 0.12;
  out.neck = [0.86 * graze + reach + nod, look * 0.34, 0];
  out.neck_up = [0.5 * graze + reach * 0.4, look * 0.33, 0];
  out.head = [0.12 * graze - reach * 1.1 - nod + nibble + alarm * 0.1, look * 0.33, 0];
  // Ears turn on their own; alarmed, both point forward and stay still.
  const ear = (k: number) => (1 - alarm) * (abs(sin(t * 0.43 + seed * k)) > 0.92 ? 0.5 * sin(t * 9) : 0);
  out.ear_l = [alarm * 0.25 + run * -0.5, ear(1), 0];
  out.ear_r = [alarm * 0.25 + run * -0.5, ear(1.7), 0];
  out.tail = [run * -1.1 - alarm * 0.3, sin(t * 6 + seed) * 0.35 * (sin(t * 0.31 + seed) > 0.4 ? 1 - alarm : 0), 0];
  out.tail_tip = [run * -0.1 + sin(phase * 2 * PI) * 0.08 * go, 0, 0];
  return out;
}
