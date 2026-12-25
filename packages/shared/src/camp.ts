import { CAMP, CAMP_ITEMS, inWoods } from './woods.ts';

/** From full to red embers. */
export const FIRE_BURNS_MS = 600_000;
/** What one log adds; a full fire is 1. */
export const LOG_FUEL = 0.3;
/** How close you must be to pick something up or feed the fire. */
export const CAMP_REACH = 1.9;

export const campDistance = (x: number, z: number) => Math.hypot(x - CAMP.x, z - CAMP.z);
const spot = (model: string) => { const i = CAMP_ITEMS.find((c) => c.model === model)!; return { x: CAMP.x + i.dx, z: CAMP.z + i.dz }; };
export const WOODPILE = spot('firewood');
export const nearSpot = (p: { x: number; z: number }, at: { x: number; z: number }, reach = CAMP_REACH) => Math.hypot(p.x - at.x, p.z - at.z) < reach;
/** In front of the fire or a bench: anywhere the fire can be reached from. */
export const nearFire = (p: { x: number; z: number }) => inWoods(p.x) && campDistance(p.x, p.z) < 2.3;

/** Where the guitar leans, against the end of a bench. */
export const GUITAR_REST = { x: CAMP.x + 1.27, z: CAMP.z + 2.62 };

export type CampThing = 'log';
/** Sent whole whenever it changes. `fuel` was measured as it left the server and burns on from there. */
export interface CampState { fuel: number; held: [id: number, thing: CampThing][] }
