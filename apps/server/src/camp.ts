import { FIRE_BURNS_MS, LOG_FUEL, WOODPILE, nearFire, nearSpot, type CampState, type CampThing } from '@iter/shared';

interface Camper { id: number; x: number; z: number }

/** The campsite of one room: the fire and what people carry. Time is passed in. */
export class Camp {
  private fuel = 1;
  private at = 0;
  readonly held = new Map<number, CampThing>();

  fuelAt(now: number) { return Math.max(0, this.fuel - (now - this.at) / FIRE_BURNS_MS); }
  /** Picks a log off the pile. True if something changed, as with everything below. */
  takeLog(p: Camper) {
    if (this.held.has(p.id) || !nearSpot(p, WOODPILE)) return false;
    this.held.set(p.id, 'log');
    return true;
  }
  feed(p: Camper, now: number) {
    if (this.held.get(p.id) !== 'log' || !nearFire(p)) return false;
    this.held.delete(p.id);
    this.fuel = Math.min(1, this.fuelAt(now) + LOG_FUEL);
    this.at = now;
    return true;
  }
  leave(id: number) { return this.held.delete(id); }
  state(now: number): CampState { return { fuel: Math.round(this.fuelAt(now) * 1000) / 1000, held: [...this.held] }; }
}
