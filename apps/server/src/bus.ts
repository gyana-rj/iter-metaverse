import {
  BUS, BUSES, BUS_EDGE, BUS_SEATS, PLAYER_RADIUS, atBusDoor, busPath, busPose, busReach, busSigns, busesHere, driveTime, driven, fromBus, groundAt, inWay, isBlocked, istDay, parkedPose, planned, seatAt, studentSeats, toBus,
  type BusNo, type BusPose, type BusRow, type ClockState, type Leg, type Seated,
} from '@iter/shared';

/** How long someone may stand in front of a bus before they are led to the side. */
export const WAIT_MS = 8_000;
/** Bus 1 stops this many metres before it would reverse, until Bus 2 has parked: closer, and each would wait for the other for ever. */
const KEEP_BACK = 120;
/** Closer than this there is no room to brake. */
const AT_ONCE = 1.8;
const HORN_EVERY = 2_600, TELL_EVERY = 250, BRAKING_EVERY = 50, LEAD_SPEED = 2.4, LATE = 1_500;

interface Bus { leg: Leg; t: number; rate: number; honkAt: number; pose: BusPose }
export interface Walker { id: number; x: number; y: number; z: number }
type Event = { e: 'horn'; bus: BusNo } | { e: 'led'; id: number; x: number; z: number } | { e: 'edge'; ids: number[] };

/** Drives the buses of one room by the campus clock. The timetable alone says where they are after a restart or when nobody was here to see them; only people in the way make them late. */
export class Buses {
  /** Who sits where, by player id. */
  seats = new Map<number, { bus: BusNo; seat: number }>();
  /** Somebody sat down or got up since the last look. */
  changed = false;
  private buses: Bus[] | undefined;
  private last = { now: -Infinity, clock: 0 };
  private told = { at: -Infinity, what: '' };
  /** Since when each person has stood in front, and where those are being led who stood there too long. */
  private waiting = new Map<number, number>();
  private leading = new Map<number, { x: number; z: number }>();
  /** Those led aside since the buses last stood still. The next time they are led at once, or one person could hold a bus all evening. */
  private ledBefore = new Set<number>();

  /** Follows the timetable to the letter. */
  private set(clock: number) {
    this.buses = BUSES.map((b) => { const { leg, t } = planned(b, clock); return { leg, t, rate: 1, honkAt: -Infinity, pose: this.at(b, leg, t).pose }; });
  }
  private at(b: BusNo, leg: Leg, t: number) {
    if (leg === 'parked' || leg === 'gone') return { pose: parkedPose(b), s: 0, v: 0 };
    const path = busPath(b, leg), { s, v } = driven(path, t);
    return { pose: busPose(path, s), s, v };
  }
  /** Makes the buses solid for whatever is checked next: this room's, and only while they stand, because nobody may be caught inside a moving one. */
  stand() { busesHere.splice(0, busesHere.length, ...(this.buses ?? []).filter((b) => b.leg === 'parked' || (b.leg !== 'gone' && b.rate === 0)).map((b) => b.pose)); }
  /** One of them is on the road. */
  get moving() { return !!this.buses?.some((b) => b.leg === 'out' || b.leg === 'in'); }
  rows(): BusRow[] { return (this.buses ?? []).map((b) => [b.leg, Math.round(b.t * 100) / 100, Math.round(b.rate * 100) / 100]); }
  seated(): Seated[] { return [...this.seats].map(([id, { bus, seat }]) => [id, bus, seat]); }
  /** Where someone's seat is now. */
  placeOf(id: number) {
    const s = this.seats.get(id), b = s && this.buses?.[s.bus];
    if (!b) return undefined;
    const { ahead, left } = seatAt(s.seat);
    return { ...fromBus(b.pose, ahead, left), y: BUS.floor, yaw: b.pose.yaw };
  }

  /** Takes a seat, or another one. Says why not, or nothing if they sit. `back` is someone whose connection dropped. */
  sit(p: Walker, bus: BusNo, seat: number, clock: number, back = false): string | undefined {
    const b = this.buses?.[bus], mine = this.seats.get(p.id);
    if (!b || seat < 0 || seat >= BUS_SEATS) return 'That seat is not there';
    if (mine ? mine.bus !== bus : !back && !(busSigns(bus, b.leg, clock).doors && atBusDoor(b.pose, p.x, p.z))) return 'The door is closed. Come to it between 6:40 PM and the time it leaves.';
    if (b.leg === 'gone' || studentSeats(istDay(clock), bus).includes(seat) || [...this.seats].some(([id, s]) => id !== p.id && s.bus === bus && s.seat === seat)) return 'Somebody has that seat already';
    this.seats.set(p.id, { bus, seat });
    this.waiting.delete(p.id);
    this.leading.delete(p.id);
    this.changed = true;
    return undefined;
  }
  /** Back into the bus after a lost connection or a restart: the same seat, or any other that is free. False if the bus has gone. */
  resume(p: Walker, { bus, seat }: { bus: BusNo; seat: number }, clock: number): boolean {
    if (!this.buses) this.set(clock);
    return this.buses![bus]!.leg !== 'gone' && this.at(bus, this.buses![bus]!.leg, this.buses![bus]!.t).pose.z > BUS_EDGE && [seat, ...Array.from({ length: BUS_SEATS }, (_, n) => n)].some((n) => !this.sit(p, bus, n, clock, true));
  }
  leave(id: number) { this.waiting.delete(id); this.leading.delete(id); if (this.seats.delete(id)) this.changed = true; }
  /** Where someone who gets off stands then, or undefined while the bus drives. */
  off(id: number): { x: number; z: number; yaw: number } | undefined {
    const s = this.seats.get(id), b = s && this.buses?.[s.bus];
    if (!b || (b.leg !== 'parked' && b.rate > 0)) return undefined;
    const door = fromBus(b.pose, BUS.doorAt, BUS.half + PLAYER_RADIUS + 0.35), at = this.free(door, s.bus) ?? door;
    return { ...at, yaw: b.pose.yaw + Math.PI / 2 };
  }

  /** The nearest place beside the road that can be walked to in a straight line, never through a wall. */
  private free(from: { x: number; z: number }, bus: BusNo): { x: number; z: number } | undefined {
    const b = this.buses![bus]!, { s } = this.at(bus, b.leg, b.t), path = b.leg === 'out' || b.leg === 'in' ? busPath(bus, b.leg) : undefined;
    this.stand();
    const clear = (x: number, z: number) => !isBlocked(x, z, groundAt(x, z, 0), PLAYER_RADIUS) && groundAt(x, z, 0) < 0.3 && this.buses!.every((o) => { const { ahead, left } = toBus(o.pose, x, z); return o.leg === 'gone' || Math.abs(left) > BUS.half + 0.4 || Math.abs(ahead) > BUS.nose + 0.4; });
    for (const spare of [0.8, 0.45]) for (let r = 0; r <= 9; r += 0.5) for (let k = 0; k < (r ? 20 : 1); k++) {
      const a = b.pose.yaw + (k % 2 ? -1 : 1) * (Math.PI / 2 + Math.floor(k / 4) * 0.314 * (k % 4 < 2 ? 1 : -1)), x = from.x + Math.sin(a) * r, z = from.z + Math.cos(a) * r;
      if (!clear(x, z) || (path && inWay(path, s, 16, x, z, spare))) continue;
      busesHere.length = 0; // out from under the bus's nose is allowed; through a wall is not
      let open = true;
      for (let d = 0.25; d < r && open; d += 0.25) open = !isBlocked(from.x + Math.sin(a) * d, from.z + Math.cos(a) * d, 0, 0.3);
      this.stand();
      if (open) return { x, z };
    }
    return undefined;
  }

  /** `people` are all who are on campus and not in a bus. */
  tick(now: number, { now: clock, speed }: ClockState, people: readonly Walker[]): Event[] {
    const events: Event[] = [], real = now - this.last.now, passed = clock - this.last.clock;
    // Nobody was here for a while, or somebody set the clock.
    if (!this.buses || real > LATE || Math.abs(passed - real * speed) > 2_000 + 200 * speed) {
      const were = this.buses?.map((b) => b.leg);
      this.set(clock);
      this.waiting.clear();
      this.leading.clear();
      if (were) for (const [id, s] of this.seats) if (this.buses![s.bus]!.leg === 'gone') { events.push({ e: 'edge', ids: [id] }); }
    } else for (const b of BUSES) this.drive(b, now, clock, Math.max(0, passed) / 1000, people, events);
    this.last = { now, clock };
    this.lead(people, real, events);
    return events;
  }
  private drive(b: BusNo, now: number, clock: number, passed: number, people: readonly Walker[], events: Event[]) {
    const me = this.buses![b]!, plan = planned(b, clock);
    if (me.leg === 'parked' || me.leg === 'gone') {
      if (plan.leg !== (me.leg === 'parked' ? 'out' : 'in')) return;
      Object.assign(me, { leg: plan.leg, t: plan.t, rate: 1 });
    }
    const leg = me.leg as 'out' | 'in', path = busPath(b, leg), { s, v } = driven(path, me.t), reach = busReach(v * me.rate), other = this.buses![1 - b]!;
    const inFront = people.filter((p) => p.y < 2.5 && inWay(path, s, reach, p.x, p.z));
    const bus = other.leg !== 'gone' && [-BUS.tail, 0, BUS.nose].some((a) => [-BUS.half, BUS.half].some((l) => { const q = fromBus(other.pose, a, l); return inWay(path, s, reach, q.x, q.z, 0.1); }));
    const stop = inFront.length > 0 || bus || (b === 0 && leg === 'in' && other.leg === 'in' && s + reach > path.back - KEEP_BACK);
    // Braking takes the same way whatever the speed; setting off again is gentle.
    me.rate = inFront.some((p) => inWay(path, s, AT_ONCE, p.x, p.z)) ? 0 : stop ? Math.max(0, me.rate - Math.max(0.08, (2.6 * passed) / Math.max(v, 0.5))) : Math.min(1, me.rate + passed * 0.45);
    me.t += passed * me.rate;
    if (me.t >= driveTime(path)) { Object.assign(me, { leg: leg === 'out' ? 'gone' : 'parked', t: 0, rate: 1 }); me.pose = parkedPose(b); return; }
    me.pose = this.at(b, leg, me.t).pose;
    if (inFront.length && now > me.honkAt) { me.honkAt = now + HORN_EVERY; events.push({ e: 'horn', bus: b }); }
    for (const p of inFront) {
      const since = this.waiting.get(p.id) ?? now;
      this.waiting.set(p.id, since);
      if ((now - since < WAIT_MS && !this.ledBefore.has(p.id)) || this.leading.has(p.id)) continue;
      const to = this.free(p, b);
      if (to) this.leading.set(p.id, to);
    }
    if (me.pose.z < BUS_EDGE) { const ids = [...this.seats].filter(([, o]) => o.bus === b).map(([id]) => id); if (ids.length) events.push({ e: 'edge', ids }); }
  }
  private lead(people: readonly Walker[], real: number, events: Event[]) {
    const here = new Map(people.map((p) => [p.id, p]));
    if (!this.moving) this.ledBefore.clear();
    // Whoever stands under a parked or waiting bus, however they got there, is led out at once.
    BUSES.forEach((b) => { const { leg, rate, pose } = this.buses![b]!; if (leg !== 'parked' && (leg === 'gone' || rate)) return; for (const p of people) { const { ahead, left } = toBus(pose, p.x, p.z); if (Math.abs(left) < BUS.half + 0.1 && ahead < BUS.nose + 0.1 && ahead > -BUS.tail - 0.1 && !this.leading.has(p.id)) { const to = this.free(p, b); if (to) this.leading.set(p.id, to); } } });
    for (const [id, to] of this.leading) {
      const p = here.get(id);
      if (!p) { this.leading.delete(id); continue; }
      const d = Math.hypot(to.x - p.x, to.z - p.z), k = Math.min(1, (LEAD_SPEED * real) / 1000 / Math.max(d, 0.01));
      events.push({ e: 'led', id, x: p.x + (to.x - p.x) * k, z: p.z + (to.z - p.z) * k });
      if (k === 1) { this.leading.delete(id); this.waiting.delete(id); this.ledBefore.add(id); }
    }
    for (const id of this.waiting.keys()) if (!here.has(id) || !this.moving || !this.near(here.get(id)!)) this.waiting.delete(id);
  }
  /** Still in front of a bus, or so close that a step back and forth does not start the wait again. */
  private near(p: Walker) { return BUSES.some((b) => { const { leg, t } = this.buses![b]!; return (leg === 'out' || leg === 'in') && inWay(busPath(b, leg), driven(busPath(b, leg), t).s, 5, p.x, p.z, 0.8); }); }

  /** The rows, if it is time to send them: a few times a second on the road, and at once when a bus sets off, stops or arrives. */
  news(now: number): BusRow[] | undefined {
    const what = (this.buses ?? []).map((b) => `${b.leg}${b.leg === 'out' || b.leg === 'in' ? Number(b.rate > 0) : ''}`).join();
    if (what === this.told.what && (!this.moving || now < this.told.at + (this.buses!.some((b) => b.rate > 0 && b.rate < 1) ? BRAKING_EVERY : TELL_EVERY))) return undefined;
    this.told = { at: now, what };
    return this.rows();
  }
}
