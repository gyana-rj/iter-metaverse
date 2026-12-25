import {
  BRAND_MS, BRAND_USES, CAMP, CHORDS, FIRE_BURNS_MS, LOG_FUEL, PHOTO_MS, REACTIONS, SEATS, TRACKS, WOODPILE, atCamp, donenessOf, inWoods, nearFire, nearSpot,
  type CampAct, type CampDeed, type CampState, type CampThing,
} from '@iter/shared';

interface Camper { id: number; x: number; z: number }
type Feat = 'marshmallow' | 'story';
export type CampEvent =
  | { e: 'deed'; id: number; what: CampDeed; n: number }
  | { e: 'place'; id: number; x: number; z: number; yaw: number }
  | { e: 'award'; id: number; feat: Feat };

/** A story counts for whoever sat through this much of it. */
export const STORY_HEARD_MS = 30_000;
/** Nobody keeps the torch, and the quiet, for longer than this. */
const STORY_MAX_MS = 300_000;
const VOTE_MS = 60_000, CHEERS_MS = 3_000;

/** The campsite of one room: the fire, the seats, what people carry, the party, stories and photos. Time is passed in. */
export class Camp {
  /** What happened since it was last read; the room acts on it and empties it. */
  events: CampEvent[] = [];
  readonly seats: number[] = SEATS.map(() => 0);
  readonly held = new Map<number, { thing: CampThing; cook: number; /** When it went over the fire, or 0. */ since: number; /** A burning branch: until when, and how often it still helps. */ until?: number; left?: number }>();
  private fuel = 1;
  private at = 0;
  private party: { track: number; at: number } | null = null;
  private vote: { ids: Set<number>; track: number; until: number } | null = null;
  private story: { id: number; at: number; lines: number; heard: Map<number, number> } | null = null;
  private photoAt = 0;
  private raised = new Map<number, number>();
  /** How many are at the camp, as of the last tick. */
  private here = 0;

  fuelAt(now: number) { return Math.max(0, this.fuel - (now - this.at) / FIRE_BURNS_MS); }
  seatOf(id: number) { return this.seats.indexOf(id); }
  partyOn() { return !!this.party; }
  /** Half of the people at the camp, and never nobody. */
  private need() { return Math.max(1, Math.ceil(this.here / 2)); }

  /** True if the state changed and everyone should hear it. */
  act(p: Camper, act: CampAct, n: number, now: number): boolean {
    const { id } = p, seat = this.seatOf(id), item = this.held.get(id);
    if (act === 'brand' && item?.thing === 'brand') return this.held.delete(id); // put out anywhere
    if (!inWoods(p.x) || !atCamp(p)) return false;
    const deed = (what: CampDeed, k = 0) => { this.events.push({ e: 'deed', id, what, n: k }); return false; };
    const take = (thing: CampThing) => { this.held.set(id, { thing, cook: 0, since: 0 }); return true; };
    switch (act) {
      case 'log':
        return seat < 0 && !item && nearSpot(p, WOODPILE) && take('log');
      case 'brand':
        if (seat >= 0 || item || !nearFire(p) || !this.fuelAt(now)) return false;
        this.held.set(id, { thing: 'brand', cook: 0, since: 0, until: now + BRAND_MS, left: BRAND_USES });
        return true;
      case 'feed':
        if (item?.thing !== 'log' || !nearFire(p)) return false;
        this.held.delete(id);
        this.fuel = Math.min(1, this.fuelAt(now) + LOG_FUEL);
        this.at = now;
        return true;
      case 'sit': {
        const s = SEATS[n];
        if (seat >= 0 || !s || this.seats[n] || item || Math.hypot(p.x - s.x, p.z - s.z) > 1.8) return false;
        this.seats[n] = id;
        this.events.push({ e: 'place', id, x: s.x, z: s.z, yaw: s.yaw });
        return true;
      }
      case 'agree':
        return this.agree(id, now);
      case 'react':
        return n in REACTIONS && deed('react', n);
    }
    if (seat < 0) return false; // the rest is for people who sit
    switch (act) {
      case 'stand': {
        const s = SEATS[seat]!;
        this.leaveSeat(id, now);
        this.events.push({ e: 'place', id, x: s.standX, z: s.standZ, yaw: s.yaw });
        return true;
      }
      case 'stick': return !item && take('stick');
      case 'chai': return !item && take('cup');
      case 'guitar': return !item && ![...this.held.values()].some((h) => h.thing === 'guitar') && take('guitar');
      case 'over':
        if (item?.thing !== 'stick' || item.since) return false;
        item.since = now;
        return true;
      case 'out':
        if (item?.thing !== 'stick' || !item.since) return false;
        this.pull(id, now);
        return true;
      case 'eat':
        if (item?.thing !== 'stick') return false;
        this.pull(id, now);
        deed('eat', donenessOf(item.cook));
        this.held.delete(id);
        return true;
      case 'sip': return item?.thing === 'cup' && deed('sip');
      case 'cheers': {
        if (item?.thing !== 'cup') return false;
        const other = this.beside(seat).find((o) => (this.raised.get(o) ?? -Infinity) > now - CHEERS_MS && this.held.get(o)?.thing === 'cup');
        deed('cheers');
        if (!other) { this.raised.set(id, now); return false; }
        this.raised.delete(other);
        return deed('clink', other);
      }
      case 'strum': return item?.thing === 'guitar' && n in CHORDS && deed('strum', n);
      case 'pass': {
        if (!item || item.thing === 'torch' || item.thing === 'brand') return false;
        const to = this.beside(seat).find((o) => !this.held.has(o));
        if (!to) return false;
        this.pull(id, now);
        this.held.delete(id);
        this.held.set(to, item);
        return true;
      }
      case 'down':
        if (!item) return false;
        this.held.delete(id);
        if (item.thing === 'torch') this.endStory(now);
        return true;
      case 'party':
        if (this.vote || !(n in TRACKS)) return false;
        this.vote = { ids: new Set(), track: n, until: now + VOTE_MS };
        return this.agree(id, now);
      case 'track':
        if (!this.party || !(n in TRACKS) || n === this.party.track) return false;
        this.party = { track: n, at: now };
        return true;
      case 'story':
        if (this.story || item) return false;
        this.story = { id, at: now, lines: 0, heard: new Map() };
        return take('torch');
      case 'photo':
        if (this.photoAt) return false;
        this.photoAt = now + PHOTO_MS;
        return true;
    }
    return false;
  }
  /** Whoever tells the story said something. */
  told(id: number) { if (this.story?.id === id) this.story.lines++; }

  /** Lets go of people who left, and ends what has run its time. True if everyone should hear. */
  tick(now: number, players: ReadonlyMap<number, Camper>): boolean {
    let changed = false;
    const at = (id: number) => { const p = players.get(id); return !!p && inWoods(p.x) && atCamp(p); };
    const was = this.here;
    this.here = 0;
    for (const p of players.values()) if (at(p.id)) this.here++;
    for (const id of new Set([...this.seats, ...this.held.keys(), ...(this.vote?.ids ?? [])])) {
      if (!id) continue;
      const { until } = this.held.get(id) ?? {}, gone = !players.has(id) || !inWoods(players.get(id)!.x);
      if (until && now > until) { this.held.delete(id); changed = true; }
      else if (until && !gone) { if (!at(id)) changed = this.vote?.ids.delete(id) || changed; } // it may be carried into the forest
      else if (!at(id)) changed = this.leave(id, now) || changed;
    }
    if (this.vote && (this.here !== was || now > this.vote.until)) {
      changed = true;
      if (now > this.vote.until || !this.here) this.vote = null;
      else this.count(now);
    }
    if (this.party && !this.here) { this.party = null; changed = true; }
    if (this.photoAt && now >= this.photoAt) { this.photoAt = 0; changed = true; }
    if (this.story) {
      const { id, heard } = this.story;
      for (const s of this.seats) if (s && s !== id && !heard.has(s)) heard.set(s, now);
      for (const h of heard.keys()) if (this.seatOf(h) < 0) heard.delete(h);
      if (now > this.story.at + STORY_MAX_MS) { this.held.delete(id); this.endStory(now); changed = true; }
    }
    return changed;
  }
  brand(id: number) { return this.held.get(id)?.thing === 'brand'; }
  /** It drove something back, and burns out after the last time. */
  flared(id: number) { const h = this.held.get(id); if (h?.left && !--h.left) this.held.delete(id); }
  /** Gone from the camp, whatever they were doing. */
  leave(id: number, now: number): boolean {
    const had = this.held.has(id), sat = this.leaveSeat(id, now), voted = this.vote?.ids.delete(id) ?? false;
    if (this.vote && !this.vote.ids.size) this.vote = null;
    return had || sat || voted;
  }

  state(now: number): Omit<CampState, 'voice'> {
    return {
      fuel: Math.round(this.fuelAt(now) * 1000) / 1000, seats: [...this.seats],
      held: [...this.held].map(([id, h]) => ({ id, thing: h.thing, cook: Math.round(h.cook + (h.since ? now - h.since : 0)), over: !!h.since, ...(h.left && { left: h.left }) })),
      party: this.party && { track: this.party.track, ms: Math.round(now - this.party.at) },
      vote: this.vote && { ids: [...this.vote.ids], need: this.need(), track: this.vote.track },
      story: this.story?.id ?? 0, photo: this.photoAt ? Math.max(1, Math.round(this.photoAt - now)) : 0,
    };
  }

  private agree(id: number, now: number) {
    if (!this.vote || this.vote.ids.has(id)) return false;
    this.vote.ids.add(id);
    this.count(now);
    return true;
  }
  /** The party starts, or stops, as soon as half the camp agrees. */
  private count(now: number) {
    if (!this.vote || this.vote.ids.size < this.need()) return;
    this.party = this.party ? null : { track: this.vote.track, at: now };
    this.vote = null;
  }
  /** Takes a marshmallow off the fire. The first golden one of the day earns something. */
  private pull(id: number, now: number) {
    const item = this.held.get(id);
    if (!item?.since) return;
    item.cook += now - item.since;
    item.since = 0;
    const n = donenessOf(item.cook);
    this.events.push({ e: 'deed', id, what: 'out', n });
    if (n === 1) this.events.push({ e: 'award', id, feat: 'marshmallow' });
  }
  /** The people on the next seats, both ways round the fire. */
  private beside(seat: number) { return [1, -1].map((d) => this.seats[(seat + d + SEATS.length) % SEATS.length]!).filter(Boolean); }
  private leaveSeat(id: number, now: number) {
    const seat = this.seatOf(id);
    if (seat >= 0) this.seats[seat] = 0;
    this.held.delete(id);
    this.raised.delete(id);
    if (this.story?.id === id) this.endStory(now);
    this.story?.heard.delete(id);
    return seat >= 0;
  }
  private endStory(now: number) {
    if (!this.story) return;
    if (this.story.lines) for (const [id, since] of this.story.heard) if (now - since >= STORY_HEARD_MS) this.events.push({ e: 'award', id, feat: 'story' });
    this.story = null;
  }
}
/** Someone who drops out while sitting comes back standing in front of the seat, not inside the bench. */
export const besideSeat = (seat: number) => ({ x: SEATS[seat]!.standX, y: CAMP.y, z: SEATS[seat]!.standZ });
