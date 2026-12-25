import type { Body } from '../net.ts';
import { type Pose, STAND } from '../players/pose.ts';

/** Beats since the party's music began, kept up once a frame, so that poses stay free of the store. */
export const music = { beat: 0 };

const { sin, cos, abs, max } = Math;
/** On a bench, facing the fire: hips on the wood, feet flat in front. */
export const seated = (): Pose => ({ // made when asked for: this file and pose.ts load each other
  ...STAND, hipY: 0.555, hipZ: -0.03, hipPitch: -0.06, bend: 0.24, nod: -0.06, armLx: -0.62, armRx: -0.62, armLz: 0.16, armRz: -0.16, elbowL: 0.72, elbowR: 0.72,
  footLx: 0.12, footLz: 0.47, footRx: -0.12, footRz: 0.43,
});
/** How each person holds themselves right now. A change of this fades in. */
export function stance(b: Body, id: number, now: number): string {
  const d = b.deed && now - b.deed.at < (b.deed.what === 'cheers' ? 2200 : b.deed.what === 'sip' ? 1700 : b.deed.what === 'react' ? 1600 : 0) ? b.deed : undefined;
  if (d && d.what !== 'react') return d.what;
  if (b.emote && now < b.emoteUntil) return `arms${b.emote}`;
  if (d) return `react${d.n}`;
  if (b.held === 'stick') return b.item?.over ? 'toast' : 'stick';
  if (b.held) return b.held;
  if (b.bus) return 'knees';
  // Empty hands: now on the knees, now held out to the fire, now leaning forward. Everyone at their own time.
  return ['warm', 'knees', 'warm', 'lean'][Math.floor(now / 7000 + id * 1.7) % 4]!;
}
export function sitting(b: Body, id: number, what: string, now: number, arms: (emote: Body['emote']) => Pose): Pose {
  const t = now / 1000 + id * 2.7, breath = sin(t * 1.8), base = seated(), p: Pose = { ...base, bend: base.bend + 0.014 * breath, nod: base.nod + 0.03 * sin(t * 0.7), look: 0.12 * sin(t * 0.31), tilt: 0.02 * sin(t * 0.43) };
  if (what.startsWith('arms')) { // waving, cheering and dancing from the bench: the arms do it and the legs stay
    const e = arms(Number(what.slice(4)) as Body['emote']), hop = b.emote > 4 ? abs(sin(music.beat * Math.PI)) : 0;
    return { ...p, bend: 0.1, twist: e.twist * 0.7, tilt: e.tilt, look: e.look, armLx: e.armLx, armLz: e.armLz, armLy: e.armLy, elbowL: e.elbowL, armRx: e.armRx, armRz: e.armRz, armRy: e.armRy, elbowR: e.elbowR, hipY: p.hipY + 0.02 * hop };
  }
  const right = (armRx: number, elbowR: number, armRz = -0.14, armRy = 0) => ({ ...p, armRx, elbowR, armRz, armRy });
  switch (what) {
    case 'warm': { const rub = 0.05 * sin(t * 5) * max(0, sin(t * 0.6)); return { ...p, bend: 0.32 + 0.014 * breath, armLx: -1.12 + rub, armRx: -1.12 - rub, armLz: 0.05, armRz: -0.05, elbowL: 0.42, elbowR: 0.42 }; }
    case 'lean': return { ...p, bend: 0.5 + 0.014 * breath, nod: -0.3, armLx: -0.95, armRx: -0.95, armLz: 0.1, armRz: -0.1, elbowL: 0.95, elbowR: 0.95 };
    case 'toast': return { ...right(-0.98 + 0.02 * sin(t * 1.3), 0.35), bend: 0.34, armLx: -0.75, elbowL: 0.85 };
    case 'stick': return right(-0.72, 0.95);
    case 'cup': return right(-0.5, 1.45);
    case 'sip': { const k = sin(Math.min(1, (now - b.deed!.at) / 1700) * Math.PI); return { ...right(-0.5 - 0.75 * k, 1.45 + 0.75 * k, -0.14 - 0.1 * k), nod: -0.06 - 0.22 * k }; }
    case 'cheers': return { ...right(-1.95, 0.35, -0.2), bend: 0.14, nod: -0.15 };
    case 'guitar': {
      const hit = b.deed?.what === 'strum' ? Math.exp(-(now - b.deed.at) / 110) : 0;
      return { ...p, bend: 0.16, nod: 0.12, look: 0.14, tilt: 0.03 * sin(t * 1.5), armRx: -0.38 + 0.3 * hit, armRz: -0.42, armRy: 0.75, elbowR: 1.38 - 0.25 * hit, armLx: -0.62, armLz: 0.55, armLy: 0.1, elbowL: 1.32 };
    }
    case 'torch': return { ...right(-0.62, 1.75, -0.02, 0.5), bend: 0.34, nod: -0.14, armLx: -0.8 + 0.12 * sin(t * 1.1), elbowL: 0.9 + 0.2 * sin(t * 0.9) };
    case 'react3': { const c = 0.13 * abs(sin(t * 11)); return { ...p, bend: 0.12, armLx: -0.95, armRx: -0.95, armLz: c, armRz: -c, armLy: 0.5, armRy: 0.5, elbowL: 1.25, elbowR: 1.25 }; }
    case 'react0': return { ...p, bend: 0.16 + 0.06 * sin(t * 13), nod: -0.24, armLx: -0.55, elbowL: 1.5, armLy: 0.8 };
    case 'react4': return { ...p, bend: 0.06, nod: -0.16, armRx: -0.85, elbowR: 2.05, armRy: 0.55, armLx: -0.4 };
  }
  return p;
}

/** Small movements of the head and the free left hand while someone speaks. */
export function talking(p: Pose, b: Body, id: number, now: number): Pose {
  if (!b.talk || now > b.talk.to) return p;
  const k = Math.min(1, (now - b.talk.from) / 350, (b.talk.to - now) / 350), t = now / 1000 + id, beatOf = sin(t * 5.2) * (0.6 + 0.4 * sin(t * 1.7));
  const busy = b.held === 'guitar' || b.held === 'log' ? 0 : k;
  const to = (from: number, want: number) => from + (want - from) * busy;
  return { ...p, nod: p.nod + k * 0.06 * sin(t * 6.1), tilt: p.tilt + k * 0.04 * sin(t * 2.3), armLx: to(p.armLx, -0.55 + 0.16 * beatOf), armLz: to(p.armLz, 0.24 + 0.08 * sin(t * 2.1)), armLy: to(p.armLy, 0.1), elbowL: to(p.elbowL, 1.35 + 0.28 * beatOf) };
}

/** The three moves of a camp party. Each is counted in beats, so everybody moves together and with the music. */
export function partyMove(move: 5 | 6 | 7): Pose {
  const b = music.beat * Math.PI, s = sin(b), up = abs(cos(b)), half = sin(b / 2);
  if (move === 5) return { // side to side
    ...STAND, hipX: 0.07 * s, hipY: 0.85 + 0.03 * up, hipRoll: 0.1 * s, tilt: -0.12 * s, cock: 0.12 * s, twist: 0.25 * half, bend: 0.08,
    armLx: -0.8 + 0.35 * s, armLz: 0.45, elbowL: 1.5, armRx: -0.8 - 0.35 * s, armRz: -0.45, elbowR: 1.5, footLx: 0.16, footLy: 0.07 * max(0, -s), footRx: -0.16, footRy: 0.07 * max(0, s), pitchL: 0.5 * max(0, -s), pitchR: 0.5 * max(0, s),
  };
  if (move === 6) return { // hands in the air
    ...STAND, hipY: 0.845 + 0.045 * up, bend: 0.04, nod: -0.15 + 0.12 * up, tilt: 0.1 * half, hipYaw: 0.25 * half, armLx: -0.15, armLz: 2.35 + 0.25 * half, elbowL: 0.55, armRx: -0.15, armRz: -2.35 + 0.25 * half, elbowR: 0.55, footLx: 0.15, footRx: -0.15,
  };
  const l = max(0, s), r = max(0, -s); // bhangra: shoulders up, knee after knee
  return {
    ...STAND, hipY: 0.86 + 0.03 * up, bend: 0.02, tilt: 0.06 * s, twist: 0.2 * half, armLx: -0.2, armLz: 1.75 + 0.22 * cos(2 * b), elbowL: 1.15, armLy: -0.9, armRx: -0.2, armRz: -1.75 - 0.22 * cos(2 * b), elbowR: 1.15, armRy: -0.9,
    footLy: 0.24 * l, footLz: 0.115 + 0.14 * l, pitchL: 0.5 * l, footRy: 0.24 * r, footRz: 0.095 + 0.14 * r, pitchR: 0.5 * r,
  };
}
