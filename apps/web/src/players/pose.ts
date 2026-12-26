import { partyMove, sitting, stance } from '../camp/sit.ts';
import type { Body } from '../net.ts';
import { ANIM } from '@iter/shared';

/**
 * Where every joint should be, in metres and radians, in the player's own space: x left, y up, z forward.
 * Legs are given by the ball of each foot and worked out backwards, so a planted foot can stay put. Zero arms hang straight down.
 */
export interface Pose {
  turn: number; hipX: number; hipY: number; hipZ: number; hipPitch: number; hipYaw: number; hipRoll: number;
  bend: number; twist: number; tilt: number; nod: number; look: number; cock: number;
  armLx: number; armLz: number; armLy: number; elbowL: number; armRx: number; armRz: number; armRy: number; elbowR: number;
  footLx: number; footLy: number; footLz: number; pitchL: number; footRx: number; footRy: number; footRz: number; pitchR: number;
  /** 1 holds the handlebar, whatever the arm angles say. */
  grip: number;
}
export const STAND: Pose = {
  turn: 0, hipX: 0, hipY: 0.908, hipZ: 0, hipPitch: 0, hipYaw: 0, hipRoll: 0, bend: 0.02, twist: 0, tilt: 0, nod: 0, look: 0, cock: 0,
  armLx: 0.02, armLz: 0.2, armLy: 0, elbowL: 0.28, armRx: 0.02, armRz: -0.2, armRy: 0, elbowR: 0.28,
  footLx: 0.105, footLy: 0, footLz: 0.115, pitchL: 0, footRx: -0.105, footRy: 0, footRz: 0.095, pitchR: 0, grip: 0,
};
const KEYS = Object.keys(STAND) as (keyof Pose)[];
export const LEG = { hipX: 0.088, drop: 0.06, thigh: 0.386, shin: 0.386, /** From ankle to the ball of the foot. */ down: 0.09, ahead: 0.11 };

const { sin, cos, abs, min, max, PI } = Math, TAU = PI * 2;
const ease = (a: number, b: number, x: number) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Smooth line through [x, value] keys. */
function keyed(keys: readonly (readonly [number, number])[], x: number) {
  const i = keys.findIndex(([at]) => x <= at);
  if (i < 1) return keys.at(i)![1];
  const [a, p] = keys[i - 1]!, [b, q] = keys[i]!;
  return p + (q - p) * ease(a, b, x);
}

/** Steps in radians per second: 8.5 at walking pace and 13 at a sprint, easing off below that. */
export const cadence = (speed: number) => (speed < 5.5 ? 4.5 + speed * 0.727 : min(13, 8.5 + (speed - 5.5) * 0.818));

/** One foot, `at` 0 to 1 through its stride. On the ground it moves back exactly as fast as the body moves forward. */
function stride(at: number, speed: number, run: number) {
  const cycle = TAU / cadence(speed), travel = speed * cycle, reach = min(0.74, travel * 0.6), down = travel > 0.01 ? reach / travel : 0.6;
  const front = reach * 0.52, back = front - reach, up = (0.13 + 0.2 * run) * min(1, speed / 2.5);
  if (at < down) return { y: 0, z: front - reach * (at / down), pitch: 0.85 * ease(0.35, 1, at / down) * min(1, speed) };
  const w = (at - down) / (1 - down), pull = -travel * (1 - down) * 0.22, h = w * w * (3 - 2 * w);
  return {
    y: up * sin(PI * w) * (1 + 0.55 * cos(PI * w)),
    z: back + (front - back) * h + pull * (w * (1 - w) ** 2 + w * w * (w - 1)),
    pitch: min(1, speed) * keyed([[0, 0.85], [0.25, 1 + 0.35 * run], [0.75, -0.12], [1, 0]], w),
  };
}

/** `phase` is in radians, with the left foot landing at 0. */
export function gait(phase: number, speed: number, run: number): Pose {
  const at = ((phase / TAU) % 1 + 1) % 1, l = stride(at, speed, run), r = stride((at + 0.5) % 1, speed, run), swing = cos(phase), go = min(1, speed / 4);
  const middle = min(0.6, 0.74 / max(0.01, (speed * TAU) / cadence(speed))) / 2, bob = -cos((at - middle) * 2 * TAU);
  const arm = (0.5 + 0.4 * run) * go, elbow = 0.45 + 1.0 * run;
  return {
    ...STAND, hipX: 0.012 * (1 - run) * sin(phase) * go, hipY: 0.878 - 0.012 * run + (0.014 + 0.012 * run) * bob * go, hipPitch: 0.05 + 0.09 * run, hipYaw: -0.13 * swing * go, hipRoll: 0.035 * sin(phase) * go,
    bend: 0.05 + 0.15 * run, twist: 0.32 * swing * go, tilt: -0.03 * sin(phase) * go, nod: -0.08 - 0.12 * run + 0.02 * bob, look: -0.19 * swing * go,
    armLx: arm * swing - 0.1 - 0.12 * run, armLz: 0.2, elbowL: elbow - 0.3 * swing * go, armRx: -arm * swing - 0.1 - 0.12 * run, armRz: -0.2, elbowR: elbow + 0.3 * swing * go,
    footLx: 0.095 - 0.02 * run, footLy: l.y, footLz: l.z, pitchL: l.pitch, footRx: -0.095 + 0.02 * run, footRy: r.y, footRz: r.z, pitchR: r.pitch,
  };
}

function idle(t: number, id: number): Pose {
  const s = t + id * 2.7, breath = sin(s * 1.9), shift = sin(s * 0.45) * 0.6 + sin(s * 0.27) * 0.4;
  const slot = Math.floor(s / 6.5), part = (s % 6.5) / 6.5; // now and then, a look to one side and back
  const glance = slot % 3 ? ease(0.1, 0.2, part) * (1 - ease(0.55, 0.68, part)) * (slot % 2 ? 0.6 : -0.5) : 0;
  return {
    ...STAND, hipX: 0.022 * shift, hipY: STAND.hipY + 0.003 * breath, hipRoll: 0.03 * shift, bend: 0.03 + 0.018 * breath, tilt: -0.035 * shift, twist: glance * 0.25, look: glance, nod: 0.02 * sin(s * 0.8),
    armLz: 0.2 + 0.012 * breath, armRz: -0.2 - 0.012 * breath, elbowL: 0.28 + 0.03 * sin(s * 0.7), elbowR: 0.28 + 0.03 * sin(s * 0.6 + 1),
  };
}

const AIR: Pose = {
  ...STAND, hipY: 0.9, bend: 0.12, nod: -0.05, armLx: -0.5, armLz: 1.05, elbowL: 0.7, armRx: -0.5, armRz: -1.05, elbowR: 0.7,
  footLy: 0.2, footLz: -0.2, pitchL: 0.8, footRy: 0.2, footRz: 0.28, pitchR: 0.15,
};
/** Seated on the scooter in assets/blender/scooter.py: hips on the seat, feet on the board, hands on the grips. */
export const RIDE: Pose = {
  ...STAND, hipY: 0.975, hipZ: -0.17, hipPitch: -0.1, bend: 0.3, nod: -0.16, armLx: -0.9, armRx: -0.9, elbowL: 0.6, elbowR: 0.6,
  footLx: 0.092, footLy: 0.327, footLz: 0.215, footRx: -0.092, footRy: 0.327, footRz: 0.215, grip: 1,
};

/** Caught: sat back on the ground, leaning on both hands. */
const PINNED: Pose = {
  ...STAND, hipY: 0.17, hipZ: -0.22, hipPitch: -0.42, bend: 0.12, nod: -0.05, armLx: 0.75, armLz: 0.42, elbowL: 0.12, armRx: 0.75, armRz: -0.42, elbowR: 0.12,
  footLx: 0.16, footLy: 0.02, footLz: 0.5, pitchL: -0.25, footRx: -0.14, footRy: 0, footRz: 0.36, pitchR: 0,
};
export const STRIKE_MS = 1400, HELP_MS = 1500;
/** Standing guard: feet apart, one hand at the belt, a slow look from side to side. */
export function watchful(p: Pose, now: number): Pose {
  const s = now / 1000, breath = sin(s * 1.3), look = 0.42 * sin(s * 0.33) * ease(0.2, 0.9, abs(sin(s * 0.165)));
  return { ...p, hipX: 0, hipRoll: 0, tilt: 0, bend: 0.005 + 0.012 * breath, twist: look * 0.2, look, nod: -0.03, footLx: 0.135, footRx: -0.135, footLz: 0.12, footRz: 0.08, armLx: 0.06, armLz: 0.27 + 0.01 * breath, elbowL: 0.2, armRx: 0.06, armRz: -0.27 - 0.01 * breath, elbowR: 0.2 };
}
/** The right hand round a staff that stands beside them. */
export const staffed = (p: Pose): Pose => ({ ...p, armRx: p.armRx * 0.15 - 0.52, armRz: -0.3, armRy: 0, elbowR: 0.9 });
/** The Guardian's staff arm: up and down on the ground, or a hand held out to someone who fell. The legs go on with what they were doing. */
export function guarding(p: Pose, body: Body, now: number): Pose {
  const s = (now - (body.strikeAt ?? -Infinity)) / 1000, h = (now - (body.helpAt ?? -Infinity)) / 1000;
  if (s < STRIKE_MS / 1000) {
    const w = ease(0, 0.2, s) * (1 - ease(1, 1.4, s)), up = 1 - ease(0.34, 0.46, s), m = (a: number, b: number) => a + (b - a) * w;
    return { ...p, armRx: m(p.armRx, -0.75 - 1.35 * up), armRz: m(p.armRz, -0.22), armRy: m(p.armRy, 0), elbowR: m(p.elbowR, 0.55 + 0.35 * up), bend: m(p.bend, 0.24 - 0.34 * up), nod: m(p.nod, 0.1 - 0.2 * up), hipY: p.hipY - 0.07 * w * (1 - up) };
  }
  if (h < HELP_MS / 1000) {
    const w = ease(0, 0.3, h) * (1 - ease(1.05, 1.5, h)), pull = ease(0.4, 1, h), m = (a: number, b: number) => a + (b - a) * w;
    return { ...p, armLx: m(p.armLx, -0.75 - 0.5 * pull), armLz: m(p.armLz, 0.1), elbowL: m(p.elbowL, 0.15 + 0.6 * pull), bend: m(p.bend, 0.62 - 0.5 * pull), nod: m(p.nod, 0.12), hipY: p.hipY - 0.06 * w * (1 - pull) };
  }
  return p;
}

function emotePose(emote: Body['emote'], t: number): Pose {
  if (emote > 4) return partyMove(emote as 5 | 6 | 7);
  if (emote === 1) {
    const w = sin(t * 11);
    return { ...idle(t, 0), tilt: 0.05, cock: -0.08, nod: -0.05, armRx: 0, armRz: -1.95, armRy: -1.45, elbowR: 0.85 + 0.4 * w };
  }
  if (emote === 2) {
    const hop = abs(sin(t * 7)), y = hop * 0.32, pump = sin(t * 13) * 0.2;
    return { ...STAND, hipY: 0.86 + y + 0.05 * hop, bend: -0.06, nod: -0.2, armLx: pump, armLz: 2.55, elbowL: 0.45, armRx: pump, armRz: -2.55, elbowR: 0.45, footLy: y, footRy: y, pitchL: 0.7 * hop, pitchR: 0.7 * hop };
  }
  if (emote === 4) {
    const y = abs(sin(t * 5)) * 0.5;
    return { ...STAND, turn: (t * 16) % TAU, hipY: 0.88 + y, armLz: 1.5, armRz: -1.5, elbowL: 0.15, elbowR: 0.15, footLy: y, footRy: y + 0.1 * min(1, y * 4), footRz: -0.06, pitchL: min(0.8, y * 3), pitchR: min(0.9, y * 4) };
  }
  const b = t * 7, s = sin(b), half = sin(b / 2);
  return {
    ...STAND, hipX: 0.055 * s, hipY: 0.858 + 0.025 * abs(cos(b)), hipYaw: half * 0.3, hipRoll: 0.09 * s, bend: 0.06, twist: half * 0.45, tilt: -0.12 * s, look: -half * 0.4, cock: 0.1 * s,
    armLx: s * 0.8 - 0.75, armLz: 0.5, elbowL: 1.35 - 0.35 * s, armRx: -s * 0.8 - 0.75, armRz: -0.5, elbowR: 1.35 + 0.35 * s,
    footLx: 0.13, footLy: max(0, -s) * 0.09, pitchL: max(0, -s) * 0.6, footRx: -0.13, footRy: max(0, s) * 0.09, pitchR: max(0, s) * 0.6,
  };
}

export const KICK_MS = 260;
const RUN_EASE = 0.2; // seconds from walk to run
/** The right leg swings through from the hip: ball met about 80 ms in, then a follow-through. The left leg keeps doing what it was doing. */
function kicking(p: Pose, k: number, moving: boolean): Pose {
  const hip = keyed([[0, -0.3], [0.32, 0.55], [0.62, 1.15], [1, 0.55]], k), knee = keyed([[0, 1.15], [0.32, 0.3], [0.62, 0.18], [1, 0.75]], k);
  const hipY = moving ? p.hipY : 0.885, shin = hip - knee, pitch = 0.55 - shin;
  const y = hipY - LEG.drop - LEG.thigh * cos(hip) - LEG.shin * cos(shin), z = LEG.thigh * sin(hip) + LEG.shin * sin(shin);
  return {
    ...p, hipY, hipPitch: -0.1, hipYaw: 0.22 - 0.4 * k, bend: 0.16 - 0.22 * sin(k * PI), twist: -0.25 + 0.2 * k, nod: 0.12, look: 0,
    armLx: -0.85, armLz: 0.75, elbowL: 0.4, armRx: 0.55, armRz: -0.8, elbowR: 0.4,
    footRx: -0.09, footRy: y - LEG.down * cos(pitch) - LEG.ahead * sin(pitch), footRz: z - LEG.down * sin(pitch) + LEG.ahead * cos(pitch), pitchR: pitch,
  };
}

/** Everything the figure remembers between frames. */
export interface Motion { phase: number; speed: number; /** 0 walking, 1 running. */ run: number; x: number; z: number; key: string; since: number; fade: number; from: Pose; shown: Pose }
export const still = (body: Pick<Body, 'x' | 'z'>): Motion => ({ phase: 0, speed: 0, run: 0, x: body.x, z: body.z, key: '', since: -Infinity, fade: 0.15, from: STAND, shown: STAND });

const wrap = (a: number) => Math.atan2(sin(a), cos(a));
export function mix(a: Pose, b: Pose, k: number): Pose {
  const out = { ...b };
  for (const key of KEYS) out[key] = a[key] + (key === 'turn' ? wrap(b.turn - a.turn) : b[key] - a[key]) * k;
  return out;
}

/** Moves on by `dt` seconds and returns what to show. A new pose fades in from whatever was showing; within a pose nothing lags, so planted feet stay planted. */
export function step(m: Motion, body: Body, id: number, dt: number, now: number): Pose {
  const t = now / 1000, gone = Math.hypot(body.x - m.x, body.z - m.z);
  if (dt > 0 && gone < 3) m.speed += (min(17, gone / dt) - m.speed) * (1 - Math.exp(-12 * dt)); // further than that is fast travel
  m.x = body.x;
  m.z = body.z;
  const moving = body.anim === ANIM.walk || body.anim === ANIM.run, emote = body.emote && now < body.emoteUntil ? body.emote : 0;
  const k = (now - body.kickAt) / KICK_MS, kick = k >= 0 && k < 1 && !body.riding;
  const seat = body.seat === undefined && !body.bus ? '' : stance(body, id, now);
  const what = now < (body.pinnedUntil ?? 0) ? 'pinned' : seat ? `sit ${seat}` : body.riding ? 'ride' : body.anim === ANIM.jump ? 'jump' : emote ? `emote${emote}` : moving ? 'walk' : 'idle', key = kick ? `kick ${body.kickAt}` : what;
  if (key !== m.key) Object.assign(m, { from: m.shown, fade: !m.key ? 0 : what === 'pinned' || m.key === 'pinned' ? 0.4 : kick ? 0.05 : seat ? 0.45 : 0.15, key, since: now - dt * 1000 }); // counted from the last frame, so a kick shows on its first
  if (moving) m.phase = (m.phase + dt * cadence(m.speed)) % TAU;
  else m.phase = 0;
  const faster = (moving ? max(0, min(1, (m.speed - 5.5) / 5)) : 0) - m.run, most = dt / RUN_EASE;
  m.run += max(-most, min(most, faster));
  let p = what === 'pinned' ? PINNED : seat ? sitting(body, id, seat, now, (e) => emotePose(e, t)) : what === 'ride' ? RIDE : what === 'jump' ? AIR : emote ? emotePose(emote, t) : moving ? gait(m.phase, m.speed, ease(0, 1, m.run)) : idle(t, id);
  if (kick) p = kicking(p, k, moving);
  const w = m.fade ? ease(0, 1, (now - m.since) / 1000 / m.fade) : 1;
  return (m.shown = w < 1 ? mix(m.from, p, w) : p);
}

/** Something from a shop in the right hand; the left hand feeds the mouth, and fans it after a spicy one. */
export function holding(p: Pose, body: Body, now: number): Pose {
  const t = (now - (body.bite?.at ?? -Infinity)) / 1000, flat = body.goods?.left !== undefined;
  let out: Pose = { ...p, armRx: (flat ? -0.62 : -0.8) + p.armRx * 0.12, armRz: -0.12, armRy: 0.15, elbowR: flat ? 1.0 : 1.05 };
  if (t < 1) { const k = ease(0, 0.35, t) * (1 - ease(0.65, 1, t)), dip = ease(0, 0.18, t) * (1 - ease(0.18, 0.4, t)); out = { ...out, armLx: p.armLx + (-1.1 + 0.25 * dip - p.armLx) * k, armLz: p.armLz + (0.05 - p.armLz) * k, armLy: (-0.6 - 0.45 * dip) * k, elbowL: p.elbowL + (2.25 - 1.15 * dip - p.elbowL) * k, nod: p.nod + 0.16 * k }; }
  return out;
}
/** Their mouth burns: a hand waves in front of it. */
export function fanning(p: Pose, body: Body, now: number): Pose {
  const t = (now - body.bite!.at) / 1000, k = ease(0.9, 1.15, t) * (1 - ease(2.9, 3.2, t)), w = sin(t * 26);
  return { ...p, armLx: p.armLx + (-1.0 - p.armLx) * k, armLz: p.armLz + (0.12 - p.armLz) * k, armLy: (-0.45 + 0.28 * w) * k, elbowL: p.elbowL + (1.95 + 0.12 * w - p.elbowL) * k, nod: p.nod - 0.16 * k, look: p.look * (1 - k), bend: p.bend - 0.05 * k };
}
