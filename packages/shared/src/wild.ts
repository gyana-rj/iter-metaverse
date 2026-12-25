import { mayScare } from './camp.ts';
import { isBlocked } from './collision.ts';
import { HUT, LAMPS, LOOP, PATH_WIDTH, STREAM, pathDistance } from './woods.ts';
import { lineDistance } from './line.ts';

/** Who lives in the woods. An animal's id is its place in this list. */
export const BEASTS = ['stag', 'doe', 'doe', 'fox', 'owl', 'owl', 'bats', 'bats'] as const;
export type Beast = (typeof BEASTS)[number];
/** `away` is out of sight. `call` is a hoot, a bark, or a colony of bats bursting out. */
export const MOOD = { rest: 0, walk: 1, run: 2, stare: 3, call: 4, away: 5 } as const;
export type Mood = (typeof MOOD)[keyof typeof MOOD];
export type WildRow = [id: number, x: number, y: number, z: number, yaw: number, mood: number];

/** Everything that can happen to you. Shared ones are seen or heard by everyone near; the rest by one player only. */
export const SCARES = {
  twig: false, steps: false, breath: false, whistle: false, dim: false, tree: false, shadow: false,
  knock: true, call: true, bell: true, shape: true, birds: true, lamps: true, prints: true, deer: true,
} as const;
export type Scare = keyof typeof SCARES;

/** Light the Way. */
export const LIGHT_MS = 4_000;
export const LIGHT_REACH = 2.2;
export interface OldLantern { x: number; z: number; lit: boolean }
/** `ms` is the time so far, or the final time once all five are lit. */
export interface LightState { lanterns: OldLantern[]; ms: number; done: boolean }
/** Quick to reach from the path but never on it: five stretches of the loop with several places in each. */
export const LANTERN_SPOTS: readonly (readonly { x: number; z: number }[])[] = Array.from({ length: 5 }, (_, part) => {
  const n = LOOP.length - 1, spots: { x: number; z: number }[] = [];
  for (let i = Math.round(((part + 0.12) * n) / 5); i < ((part + 0.95) * n) / 5; i += 7) for (const side of [-1, 1]) {
    const [ax, az] = LOOP[i]!, [bx, bz] = LOOP[i + 1]!, l = Math.hypot(bx - ax, bz - az), x = ax - ((bz - az) / l) * side * 2.7, z = az + ((bx - ax) / l) * side * 2.7;
    if (pathDistance(x, z) > PATH_WIDTH / 2 + 0.9 && lineDistance(x, z, STREAM) > 5 && !isBlocked(x, z, 0, 0.7) && [0.2, 0.4, 0.6].every((k) => !isBlocked(ax + (x - ax) * k, az + (z - az) * k, 0)) && LAMPS.every((o) => Math.hypot(o.x - x, o.z - z) > 6)) spots.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
  }
  return spots;
});

/** Where the Watcher may stand: off the path, so it can never be in the way, and not near the camp, in the stream or in the hut. */
export const OFF_PATH = 2.4;
export const canLurk = (x: number, z: number) => mayScare(x, z) && pathDistance(x, z) >= OFF_PATH && lineDistance(x, z, STREAM) > 3.4 && Math.hypot(x - HUT.x, z - HUT.z) > 5 && !isBlocked(x, z, 0, 0.35);
