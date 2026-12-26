import type { HUNTERS } from './wild.ts';

/** What the Guardian can do, and how long until they can again, in ms. Momos are once a day instead. */
export const COOLDOWN = { go: 20_000, strike: 25_000, light: 45_000, say: 60_000, call: 60_000, fireworks: 120_000 } as const;
export type Power = keyof typeof COOLDOWN;
export const POWER_ACTS = ['go', 'strike', 'light', 'call', 'fireworks', 'momos'] as const;
export const GUARD = {
  /** Metres: how far a strike spreads, the circle of light, how close is close enough to save someone who is pinned, and to help them up. */ strike: 15, light: 6, near: 30, reach: 2.5,
  lightMs: 15_000, /** Between being caught and the dark, while the Guardian is near. */ pinMs: 4_000,
  /** Nothing hunts someone who was saved for this long, and a hunter that was struck hunts nobody. */ safeMs: 60_000,
  /** Running and jumping on campus: times the usual speed, metres a second up, and metres above the usual ceiling. */ run: 1.5, jump: 8.6, rise: 0.5,
  inviteMs: 30_000,
} as const;
export type Peril = (typeof HUNTERS)[number] | 'watcher';
/** Someone who is being hunted. `pinned` is the time left before they are lost, or 0 while they still run. */
export interface Danger { id: number; by: Peril; x: number; z: number; pinned: number }
