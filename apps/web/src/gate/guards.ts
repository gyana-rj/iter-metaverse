import { BARRIER, CHECK_MS, atBarrier } from '@iter/shared';
import type { Pose } from '../players/pose.ts';

/** Where the guards stand, facing the road. The first two share the people at the barrier, the third is in the booth, the fourth walks along the closed road. */
export const POSTS = [{ x: -25.3, z: -102.75 }, { x: -21.6, z: -102.75 }, { x: -29.8, z: -105.15 }, { x: -14.6, z: -102.8 }] as const;
const BEAT = { from: -16.4, to: -12.5, speed: 1.1, rest: 5 };

/** The fourth guard's walk: there, a rest facing the road, back, a rest. */
export function beat(seconds: number): { x: number; yaw: number; walking: boolean } {
  const { from, to, speed, rest } = BEAT, walk = (to - from) / speed, t = seconds % (2 * (walk + rest)), back = t >= walk + rest, k = back ? t - walk - rest : t;
  const [a, b] = back ? [to, from] : [from, to];
  return k < walk ? { x: a + ((b - a) * k) / walk, yaw: b > a ? Math.PI / 2 : -Math.PI / 2, walking: true } : { x: b, yaw: Math.PI, walking: false };
}

export interface Caller { id: number; x: number; z: number; /** Let in today. */ cleared: boolean; /** When a guard began to look at their card. */ checkedAt?: number | undefined; /** When they were let in. */ inAt?: number | undefined; guardian?: boolean }
export type Duty = 'idle' | 'stop' | 'check' | 'wave' | 'salute' | 'attention';
const WAVE_MS = 2_600, SALUTE_MS = 1_300, SALUTE_AGAIN = 30_000;
/** The Guardian is seen from further away, and by every guard. */
const NOTICE = 12, GRAND_SALUTE_MS = 3_200;

/** What a guard does now and whom they look at. `saluted` remembers when each person last got a salute from this guard. */
export function duty(post: { x: number; z: number }, side: 0 | 1 | null, people: readonly Caller[], now: number, saluted: Map<number, number>): { what: Duty; to?: Caller } {
  const away = (p: Caller) => Math.hypot(p.x - post.x, p.z - post.z);
  const near = people.filter((p) => away(p) < 9).sort((a, b) => away(a) - away(b)), mine = side === null ? [] : near.filter((p) => Math.abs(p.id) % 2 === side);
  const checked = mine.find((p) => p.checkedAt !== undefined && now - p.checkedAt < CHECK_MS);
  if (checked) return { what: 'check', to: checked };
  const chief = people.find((p) => p.guardian && away(p) < NOTICE);
  if (chief) {
    if (now - (saluted.get(chief.id) ?? -Infinity) >= SALUTE_AGAIN) saluted.set(chief.id, now);
    return { what: now - saluted.get(chief.id)! < GRAND_SALUTE_MS ? 'salute' : 'attention', to: chief };
  }
  const waved = mine.find((p) => p.inAt !== undefined && now - p.inAt < WAVE_MS);
  if (waved) return { what: 'wave', to: waved };
  const stopped = mine.find((p) => !p.cleared && atBarrier(p));
  if (stopped) return { what: 'stop', to: stopped };
  for (const p of near) {
    const at = saluted.get(p.id) ?? -Infinity;
    if (now - at < SALUTE_MS) return { what: 'salute', to: p };
    if (!p.cleared || away(p) > 4.5 || now - at < SALUTE_AGAIN || now - (p.inAt ?? -Infinity) < 6_000) continue;
    saluted.set(p.id, now);
    return { what: 'salute', to: p };
  }
  return { what: 'idle', ...(near[0] && { to: near[0] }) };
}

/** Whether the booms are up, seen by one player: for people with a card who are close, but only a crack of time for others, so that whoever still has to show one sees them closed. */
export const isOpen = (people: readonly Caller[], iAmIn: boolean) => people.some((p) => (iAmIn && p.guardian && Math.hypot(p.x - BARRIER.x, p.z - BARRIER.z) < NOTICE) || p.cleared && Math.abs(p.x - BARRIER.x) < 4.5 && Math.abs(p.z - BARRIER.z) < (iAmIn ? 6 : 1.8));

/** The arms and head for each duty, laid over whatever the body is doing. `t` in seconds. */
export function gesture(what: Duty, t: number): Partial<Pose> {
  if (what === 'stop') return { armRx: -1.15, armRz: -0.2, armRy: 0, elbowR: 1.15, twist: 0.1 };
  if (what === 'check') return { armRx: -0.75, armRz: -0.02, armRy: 0.35, elbowR: 1.35, armLx: -0.7, armLz: 0.02, armLy: 0.35, elbowL: 1.4, nod: 0.42, bend: 0.08 };
  if (what === 'wave') { const s = Math.sin(t * 5); return { armRx: -0.95, armRz: -0.45 - 0.35 * s, armRy: -0.3, elbowR: 0.7 - 0.5 * s, twist: -0.15 * s }; }
  if (what === 'salute') return { armRx: -0.25, armRz: -1.42, armRy: -1.35, elbowR: 2.25 };
  if (what === 'attention') return { armRx: 0, armRz: -0.06, armRy: 0, elbowR: 0.08, armLx: 0, armLz: 0.06, armLy: 0, elbowL: 0.08, nod: -0.06, bend: 0, twist: 0 };
  return {};
}

/** `minute` since midnight in India. */
export const greeting = (minute: number) => `Good ${minute >= 240 && minute < 720 ? 'morning' : minute >= 720 && minute < 1020 ? 'afternoon' : 'evening'}, sir!`;

/** What is said on the way in. */
export function welcome(name: string, visitor: boolean, n: number, paid = false) {
  const lines = paid && !visitor
    ? [`Fees paid, I see. Very good, ${name}!`, `Card fine, fees paid. In you go, ${name}.`]
    : visitor
    ? [`Welcome to ITER, ${name}. Keep the pass with you.`, `All good, ${name}. Enjoy the campus!`, `Pass is fine, ${name}. Go straight in.`]
    : [`Good to see you, ${name}. Go on in.`, `All right, ${name}. Don't be late for class!`, `Thank you, ${name}. Have a good day.`];
  return lines[n % lines.length]!;
}
