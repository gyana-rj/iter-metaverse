import { CAMP, CAMP_ITEMS, inWoods } from './woods.ts';

/** From full to red embers. */
export const FIRE_BURNS_MS = 600_000;
/** What one log adds; a full fire is 1. */
export const LOG_FUEL = 0.3;
/** How close you must be to pick something up or feed the fire. */
export const CAMP_REACH = 1.9;
/** Within this of the fire you are at the camp: votes, items, photos and camp talk. */
export const CAMP_RANGE = 12;
/** Nothing frightening, sound, event or creature, may be or happen this close to the fire. Anything scary must ask `mayScare` first. */
export const CAMP_SAFE = 25;

export const campDistance = (x: number, z: number) => Math.hypot(x - CAMP.x, z - CAMP.z);
export const atCamp = (p: { x: number; z: number }) => campDistance(p.x, p.z) < CAMP_RANGE;
/** Ask for both the place of the scare and the place of whoever would see or hear it. */
export const mayScare = (x: number, z: number) => inWoods(x) && campDistance(x, z) >= CAMP_SAFE;

const spot = (model: string) => { const i = CAMP_ITEMS.find((c) => c.model === model)!; return { x: CAMP.x + i.dx, z: CAMP.z + i.dz }; };
export const WOODPILE = spot('firewood');
export const SPEAKER = spot('speaker');
/** Where the guitar leans, against the end of a bench. */
export const GUITAR_REST = { x: CAMP.x + 1.27, z: CAMP.z + 2.62 };
export const nearSpot = (p: { x: number; z: number }, at: { x: number; z: number }, reach = CAMP_REACH) => Math.hypot(p.x - at.x, p.z - at.z) < reach;
/** In front of the fire or a bench: anywhere the fire can be reached from. */
export const nearFire = (p: { x: number; z: number }) => inWoods(p.x) && campDistance(p.x, p.z) < 2.3;

/** Twelve places on the four benches, in order round the fire, so that neighbours are next to each other in the list. `yaw` faces the fire. */
export const SEATS = [0, 1, 2, 3].flatMap((k) => [-0.66, 0, 0.66].map((along) => {
  const a = (k * Math.PI) / 2, sx = Math.sin(a), sz = Math.cos(a), x = sx * 2.55 + sz * along, z = sz * 2.55 - sx * along;
  return { x: CAMP.x + x, z: CAMP.z + z, yaw: Math.atan2(-x, -z), /** Where you stand when you get up. */ standX: CAMP.x + sx * 1.75 + sz * along, standZ: CAMP.z + sz * 1.75 - sx * along };
}));
/** The nearest free seat within reach, or -1. */
export function freeSeat(p: { x: number; z: number }, taken: readonly number[]) {
  let best = -1, near = 1.35;
  SEATS.forEach((s, i) => { const d = Math.hypot(p.x - s.x, p.z - s.z); if (!taken[i] && d < near) { near = d; best = i; } });
  return best;
}

export type CampThing = 'log' | 'stick' | 'cup' | 'guitar' | 'torch' | 'brand';
/** A burning branch out of the fire: how long it burns, and how often it drives a hunter back. The only thing that can be carried out of the camp. */
export const BRAND_MS = 240_000, BRAND_USES = 3;
/** How long a marshmallow has been over the fire: raw, then golden, then burnt. */
export const GOLDEN_MS = 7_000, BURNT_MS = 10_500;
export const donenessOf = (ms: number): 0 | 1 | 2 => (ms < GOLDEN_MS ? 0 : ms < BURNT_MS ? 1 : 2);
/** All in the same key, so any two of them sound right one after the other. Strings from low to high, -1 is not played. */
export const CHORDS = [
  { name: 'G', frets: [3, 2, 0, 0, 0, 3] }, { name: 'C', frets: [-1, 3, 2, 0, 1, 0] }, { name: 'D', frets: [-1, -1, 0, 2, 3, 2] },
  { name: 'Em', frets: [0, 2, 2, 0, 0, 0] }, { name: 'Am', frets: [-1, 0, 2, 2, 1, 0] }, { name: 'Bm', frets: [-1, 2, 4, 4, 3, 2] },
] as const;
export const TRACKS = [{ name: 'Chill', bpm: 84 }, { name: 'Dance', bpm: 116 }, { name: 'Lo-fi', bpm: 74 }] as const;
export const REACTIONS = [{ icon: '😂', name: 'Laugh' }, { icon: '❤️', name: 'Heart' }, { icon: '🔥', name: 'Fire' }, { icon: '👏', name: 'Clap' }, { icon: '😮', name: 'Gasp' }] as const;
/** Each person sends their voice to every other one, and more than this is too much for a phone. */
export const VOICE_MAX = 8;
export const PHOTO_MS = 5_000;

/** `n` is a seat for sit, a chord for strum, a track for party and track, and a reaction for react. */
export const CAMP_ACTS = ['log', 'feed', 'sit', 'stand', 'stick', 'over', 'out', 'eat', 'chai', 'sip', 'cheers', 'guitar', 'strum', 'pass', 'down', 'party', 'agree', 'track', 'story', 'react', 'photo', 'brand'] as const;
export type CampAct = (typeof CAMP_ACTS)[number];
/** Things that are seen once and then over. `n` is how done a marshmallow was, the chord or the reaction. */
export type CampDeed = 'eat' | 'out' | 'sip' | 'cheers' | 'clink' | 'strum' | 'react';

/** `cook` is how long a marshmallow has cooked so far, and `over` whether it is over the fire now. */
export interface Held { id: number; thing: CampThing; cook: number; over: boolean; /** How often a burning branch still helps. */ left?: number }
/** Sent whole whenever it changes. All times were measured as it left the server and run on from there. */
export interface CampState {
  fuel: number;
  /** Who sits on each of SEATS; 0 is free. */
  seats: number[];
  held: Held[];
  /** The music, and how long it has played. */
  party: { track: number; ms: number } | null;
  /** Who wants the party to start, or to stop if it is on, how many it takes, and the track that was suggested. */
  vote: { ids: number[]; need: number; track: number } | null;
  /** Who is telling a story, or 0. */
  story: number;
  /** Until the group photo is taken, or 0. */
  photo: number;
  /** Who is in voice chat, or null when this server has none. */
  voice: number[] | null;
}
export const QUIET: CampState = { fuel: 1, seats: SEATS.map(() => 0), held: [], party: null, vote: null, story: 0, photo: 0, voice: null };
