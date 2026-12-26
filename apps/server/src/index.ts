import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import {
  ANIM, CAMP, CARRY_SPEED, ClientMessage, FUTSAL_RANGE, MATCH_MIN_MS, MAX_Y, PITCH, REACH, SCOOTER, SHOPS, SPRINT_SPEED, START, TICK_HZ, TO_CAMPUS, TO_WOODS, TRAVEL, WOODS_SPRINT, ZONES,
  MOST_BLOCKS, HOURS, atCamp, atCounter, atCrossing, atStart, canMount, canWear, gridSpot, hourText, inFeeHall, isOpen, itemOf, inWoods, isBlocked, istDay, istWeek, inYard, mayScare, onPitch, onRoad, woodsHeight,
  GUARD, istStart, BUS_STOP, boarding, fromBus, parkedPose, type ClientMessage as Client, type ClockState, type Counts, type Danger, type Feat, type Power, type Goods, type Notice, type ItemId, type Pass, type PlayerInfo, type Report, type ServerMessage, type SnapRow,
} from '@iter/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import { Buses } from './bus.ts';
import { Camp, besideSeat } from './camp.ts';
import { Counters, type Order } from './counters.ts';
import { FeeHall } from './fees.ts';
import { FearDirector, type Guest } from './fear.ts';
import { Ice } from './ice.ts';
import { HunterDirector, type Prey } from './hunter.ts';
import { FutsalMatch } from './futsal.ts';
import { GateCheck } from './gate.ts';
import { Powers, spotBeside } from './guardian.ts';
import { LightTheWay } from './lightTheWay.ts';
import { Addresses, Limiter, clientAddress } from './limiter.ts';
import { Moderation, REPORT_LINES, keyMatches } from './moderation.ts';
import { loadNotices, saveNotices } from './notices.ts';
import { makePass, passHolds } from './owner.ts';
import { Profiles, hashToken } from './profiles.ts';
import { GroupRace } from './race.ts';
import { RUSH_TIMINGS, RelicRush } from './relicRush.ts';
import { serveFolder } from './static.ts';
import { Trials } from './trial.ts';
import { type Turn, VOICE_BAR_MS, Voice, relayOnly, turnServer } from './voice.ts';
import { isAbusive, isReserved } from './words.ts';
import { Wildlife } from './wildlife.ts';

const MAX_PLAYERS = 60;
/** The one permanent room; only its notices are saved to disk. */
const MAIN_ROOM = 'campus';
const MAX_NOTICES = 30;
const HEARTBEAT_MS = 15_000;
const NOT_ALLOWED = 'has a word that is not allowed here';
const BOARD_EVERY = 5_000;
/** Someone whose connection drops in the woods comes back to the same spot if they return this soon. */
const WOODS_MEMORY_MS = 120_000;
const RIDE_CARE = 'A college bus is on the road. Ride with care and keep to the side.';
const BUS_ON_ROAD = 'A college bus is on the road, so group races wait until it has gone';
/** Animals and the Watcher are sent this often. */
const WILD_EVERY = 200;
const WAKE_MS = 1_400;

interface Player extends PlayerInfo {
  ws: WebSocket;
  room: Room;
  seq: number;
  limits: { chat: Limiter; notice: Limiter; emote: Limiter; teleport: Limiter; travel: Limiter; action: Limiter; camp: Limiter; kick: Limiter; report: Limiter; mute: Limiter; voice: Limiter; signal: Limiter };
  /** Close enough to the pitch to be sent the match. */
  nearPitch: boolean;
  /** Close enough to the Fee Counter to be sent the lines. */
  nearFees: boolean;
  /** In the match, as of the last tick. */
  playing: boolean;
  /** Which way their camera points, in the woods. */
  gaze: number;
  /** In a menu, typing or away. */
  busy: boolean;
  /** No scares. Until they choose, everyone is calm. */
  calm: boolean;
  /** Metres a second over the last tick, and where that was. */
  speed: number; wasAt: [number, number];
  /** When they came into the woods, and how often they lit all five lanterns. */
  cameAt: number; lights: number;
  /** Hashed identity. Private: publicInfo must never copy it. */
  key: string | undefined;
  /** Names this person for moderation: the key, or `#id` without one. Private too. */
  who: string;
  admin: boolean;
  /** Logged in with OWNER_KEY, whichever look they wear. Private; `guardian` is what others see. */
  owner: boolean;
  /** The Guardian's longer stride on campus holds until then: a moment more than the powers do, so nobody is pulled back when a game begins. */
  strideUntil: number;
  /** Who already took a momo from the plate they hold. */
  shared: Set<number>;
}

/** What the shops and the buses need from the server around a room. */
interface Office { bank: Profiles; powers: Powers; /** Campus time. */ hour: () => number; clock: () => ClockState; /** Real time. */ now: () => number; /** Puts a notice up, or says why not. */ post: (p: Player, text: string, poster?: true) => boolean }

class Room {
  players = new Map<number, Player>();
  notices: Notice[] = [
    { id: 0, author: 'Campus Bot', badge: 'NOTICE', text: 'Welcome to the ITER campus! Post fest updates, lost-and-found and study groups here.', at: Date.now() },
  ];
  rush: RelicRush;
  futsal = new FutsalMatch();
  trials = new Trials();
  race = new GroupRace();
  wildlife = new Wildlife(Math.random, performance.now());
  fear = new FearDirector();
  hunt = new HunterDirector();
  light = new LightTheWay();
  private wildAt = 0;
  /** Whom the Watcher reached, and when they wake at the gate: the fog needs a moment to close. */
  private waking = new Map<number, number>();
  /** Caught while the Guardian is near: when they are lost after all, and the Watcher if it was that. */
  pins = new Map<number, { until: number; watcher?: [number, number, number] }>();
  /** Saved a moment ago, so nothing hunts them until then. */
  private safeUntil = new Map<number, number>();
  /** When the Guardian's circle of light goes out. */
  private glowUntil = 0;
  private inDanger = '';
  /** Called by the Guardian, and until when they may say yes. */
  invited = new Map<number, number>();
  /** Still to be given the Guardian's free momos: their hands may be full now. */
  treats = new Set<number>();
  camp = new Camp();
  gate = new GateCheck();
  fees = new FeeHall();
  counters = new Counters();
  ice = new Ice();
  buses = new Buses();
  /** Players whose bus has left the map, and when they stand at the Main Gate. */
  private arriving = new Map<number, number>();
  private office: Office;
  /** Null when this server has no voice chat. */
  voice: Voice | null;
  /** The last chat lines, in case someone is reported. */
  recent: { id: number; who: string; name: string; text: string }[] = [];
  counts: Counts = { futsal: 0, 'race-start': 0 };
  name: string;
  /** Where people were when their connection dropped in the woods, by hashed identity. */
  lostInWoods = new Map<string, { x: number; y: number; z: number; yaw: number; pass: Pass | undefined; until: number }>();
  /** Only the main room has these, so nothing done elsewhere earns or saves progress. */
  private profiles: Profiles | undefined;
  /** Remembers who was let in at the gate, in every room. */
  private letIn: (key: string, pass: Pass) => void;
  constructor(name: string, timings: typeof RUSH_TIMINGS, voice: boolean, letIn: (key: string, pass: Pass) => void, office: Office, profiles?: Profiles) {
    this.letIn = letIn;
    this.office = office;
    this.name = name;
    this.voice = voice ? new Voice() : null;
    this.profiles = profiles;
    this.trials.record = profiles?.record ?? null;
    this.rush = new RelicRush(timings);
  }
  broadcast(msg: ServerMessage, to: (p: Player) => boolean = () => true) {
    const data = JSON.stringify(msg);
    for (const p of this.players.values()) if (to(p) && p.ws.readyState === p.ws.OPEN) p.ws.send(data);
  }
  /** The Guardian, if here and allowed to use any power: not in a game, a race, a timed lap, or while Relic Rush runs. */
  chief(): Player | undefined {
    const p = [...this.players.values()].find((o) => o.guardian);
    return p && !this.futsal.members.has(p.id) && !this.race.has(p.id) && !this.trials.riding.includes(p.id) && (p.woods || (this.rush.phase !== 'countdown' && this.rush.phase !== 'running')) ? p : undefined;
  }
  tellPowers(p: Player) { send(p.ws, { t: 'powers', ...this.office.powers.state(performance.now(), this.office.now()) }); }
  tick(now: number) {
    const chief = this.chief();
    if (chief) chief.strideUntil = now + 1500;
    this.tickTreats();
    this.tickBuses(now);
    for (const { id, pass } of this.gate.tick(now, this.players)) {
      const p = this.players.get(id)!;
      p.pass = pass;
      if (p.key) this.letIn(p.key, pass);
      this.broadcast({ t: 'gate', id, e: 'in', pass });
    }
    if (this.rush.tick(now)) this.broadcast({ t: 'rush', rush: this.rush.state(now) });
    for (const p of this.players.values())
      for (const { taken, relic } of this.rush.collect(p)) {
        this.broadcast({ t: 'rush:pickup', relicId: taken.id, playerId: p.id, relic, scores: this.rush.ranking() });
        this.award(p, 'relic');
      }
    this.tickFees(now);
    this.tickShops(now);
    this.tickFutsal(now);
    this.tickRace(now);
    this.tickWoods(now);
    this.tellDanger(now);
    // Voice is for people at the camp: walking away ends it.
    const gone = (this.voice?.ids ?? []).filter((id) => { const p = this.players.get(id); return !p || !atFire(p); }).map((id) => this.voice!.leave(id));
    if (this.camp.tick(now, this.players) || gone.length) this.tellCamp();
    this.campEvents();
    const futsal = this.futsal.humans.length, race = new Set([...this.race.ids, ...this.trials.riding]).size;
    if (futsal !== this.counts.futsal || race !== this.counts['race-start']) this.broadcast({ t: 'counts', counts: (this.counts = { futsal, 'race-start': race }) });
    // Campus and woods each hear only about their own.
    for (const woods of [false, true]) {
      const rows = [...this.players.values()].filter((p) => p.woods === woods).map((p): SnapRow => [p.id, round(p.x), round(p.y), round(p.z), round(p.yaw), p.anim, p.riding ? 1 : 0]);
      if (rows.length) this.broadcast({ t: 'snap', time: Math.round(now), rows }, (p) => p.woods === woods);
    }
  }
  /** One free plate for everyone, as soon as their hands are free. */
  private tickTreats() {
    for (const id of this.treats) {
      const p = this.players.get(id), held = p?.goods && itemOf(p.goods.item).kind;
      if (p && (p.woods || p.playing || this.race.has(id) || this.counters.has(id) || held === 'food' || held === 'block')) continue;
      this.treats.delete(id);
      if (!p) continue;
      this.give(p, { item: 'steamed', left: itemOf('steamed').left! });
      send(p.ws, { t: 'info', message: 'Momos on the Guardian! Enjoy.' });
    }
  }
  /** Does one of the Guardian's powers. The caller has checked who is asking. Returns why not, if it cannot be done. */
  power(p: Player, act: Exclude<Power, 'say'>, id?: number): string | undefined {
    const now = performance.now(), { powers } = this.office;
    if (powers.left(act, now)) return 'Not ready yet';
    if ((act === 'strike' || act === 'light') && !p.woods) return 'That works in The Woods';
    if (act === 'go') {
      const to = this.dangers(now).find((d) => d.id === id), h = this.hunt.hunter, at = to && spotBeside(to, h?.shown ? h : undefined);
      if (!to) return 'They are safe now';
      if (!at) return 'There is no safe place to stand near them';
      this.moveTo(p, at.x, at.z, Math.atan2(to.x - at.x, to.z - at.z));
    }
    if (act === 'strike') {
      this.broadcast({ t: 'strike', id: p.id, x: round(p.x), z: round(p.z) }, (o) => o.woods);
      const { saved } = this.hunt.struck(p, this.guests(now), now), pinned = [...this.pins.keys()].filter((o) => { const q = this.players.get(o)!; return Math.hypot(q.x - p.x, q.z - p.z) <= GUARD.strike; });
      for (const o of new Set([...pinned, ...(saved === undefined ? [] : [saved])])) this.save(o, p, now);
    }
    if (act === 'light') {
      this.glowUntil = now + GUARD.lightMs;
      this.broadcast({ t: 'glow', id: p.id, ms: GUARD.lightMs }, (o) => o.woods);
    }
    if (act === 'call') {
      if (this.buses.seats.has(p.id) || onPitch(p.x, p.z) || inFeeHall(p.x, p.z)) return 'Stand somewhere with room for people first';
      this.invited.clear();
      for (const o of this.players.values()) if (o !== p && !this.futsal.members.has(o.id) && !this.race.has(o.id) && !this.trials.riding.includes(o.id)) {
        this.invited.set(o.id, now + GUARD.inviteMs);
        send(o.ws, { t: 'invite', name: p.name, woods: p.woods, ms: GUARD.inviteMs });
      }
    }
    if (act === 'fireworks') {
      if (p.woods) return 'Fireworks are for the campus';
      this.broadcast({ t: 'fireworks', seed: Math.floor(Math.random() * 1e6) }, (o) => !o.woods);
    }
    powers.use(act, now);
    this.tellPowers(p);
    return undefined;
  }
  /** Off whatever they are on, and there. */
  moveTo(p: Player, x: number, z: number, yaw: number) {
    this.futsal.leave(p.id);
    this.ride(p, false);
    this.leaveBus(p);
    if (leaveCamp(p)) this.tellCamp();
    p.anim = ANIM.idle;
    place(p, x, inWoods(x) ? woodsHeight(x, z) : 0, z, yaw);
  }
  /** Says yes to the Guardian's call. Returns why not, if they cannot come. */
  come(p: Player): string | undefined {
    const now = performance.now(), chief = this.chief(), until = this.invited.get(p.id) ?? 0;
    this.invited.delete(p.id);
    if (now > until) return 'That invitation is over';
    const spots = Array.from({ length: 24 }, (_, i) => ({ x: chief ? chief.x + Math.sin(i * 2.4) * (2 + i * 0.12) : 0, z: chief ? chief.z + Math.cos(i * 2.4) * (2 + i * 0.12) : 0 }));
    const at = chief && !this.buses.seats.has(chief.id) && spots.find(({ x, z }) => inWoods(x) === chief.woods && !isBlocked(x, z, chief.woods ? woodsHeight(x, z) : 0) && !onPitch(x, z) && !inFeeHall(x, z) && (p.pass || inYard(x, z)) && [...this.players.values()].every((o) => o === p || o.woods !== chief.woods || Math.hypot(o.x - x, o.z - z) > 0.8));
    if (!at) return p.pass ? 'The Guardian is somewhere you cannot go now' : 'Show your ID card or gate pass at the Main Gate first';
    this.moveTo(p, at.x, at.z, Math.atan2(chief.x - at.x, chief.z - at.z));
    return undefined;
  }
  /** Everyone something is after, for the Guardian alone. */
  private dangers(now: number): Danger[] {
    const w = this.fear.watcher, h = this.hunt.danger, list = new Map<number, Danger['by']>();
    if (h) list.set(h.id, h.by);
    if (w?.close) list.set(w.target, 'watcher');
    for (const [id, { watcher }] of this.pins) if (watcher) list.set(id, 'watcher');
    return [...list].flatMap(([id, by]) => { const p = this.players.get(id), pin = this.pins.get(id); return p?.woods && !p.guardian ? [{ id, by, x: round(p.x), z: round(p.z), pinned: pin ? Math.max(1, Math.round(pin.until - now)) : 0 }] : []; });
  }
  private tellDanger(now: number) {
    if (now < this.dangerAt) return;
    this.dangerAt = now + WILD_EVERY;
    const p = this.chief(), list = p ? this.dangers(now) : [], key = p ? `${p.id} ${JSON.stringify(list)}` : '';
    if (p && key !== this.inDanger && (list.length || !this.inDanger.endsWith(' []'))) send(p.ws, { t: 'danger', list });
    this.inDanger = key;
  }
  private dangerAt = 0;
  /** Helped up, or freed from what was after them. */
  private save(id: number, by: Player, now: number) {
    const up = this.pins.delete(id);
    if (!this.players.has(id)) return;
    this.hunt.release(id, true, now);
    this.safeUntil.set(id, now + GUARD.safeMs);
    this.office.powers.count();
    this.broadcast({ t: 'saved', id, by: by.id, up }, (o) => o.woods);
    this.tellPowers(by);
  }
  /** Caught: carried out at once, or held for a moment if the Guardian is near enough to come. */
  private caught(id: number, now: number, chief: Player | undefined, wake: (id: number) => void, watcher?: [number, number, number]) {
    const p = this.players.get(id)!;
    if (!chief?.woods || Math.hypot(chief.x - p.x, chief.z - p.z) > GUARD.near) return wake(id);
    this.pins.set(id, { until: now + GUARD.pinMs, ...(watcher && { watcher }) });
    if (leaveCamp(p)) this.tellCamp();
    p.anim = ANIM.idle;
    place(p, p.x, p.y, p.z, p.yaw); // whatever step was on its way no longer counts
    this.broadcast({ t: 'pinned', id, ms: GUARD.pinMs }, (o) => o.woods);
  }
  private tickPins(now: number, chief: Player | undefined, wake: (id: number) => void) {
    for (const [id, { until }] of this.pins) {
      const p = this.players.get(id);
      if (!p?.woods) { this.pins.delete(id); this.broadcast({ t: 'pinned', id, ms: 0 }, (o) => o.woods); continue; } // the hunter sees that they are gone
      if (chief?.woods && Math.hypot(chief.x - p.x, chief.z - p.z) <= GUARD.reach) { this.save(id, chief, now); continue; }
      if (now < until) continue;
      this.pins.delete(id);
      this.hunt.release(id, false, now);
      this.broadcast({ t: 'pinned', id, ms: 0 }, (o) => o.woods && o.id !== id);
      wake(id);
    }
    for (const [id, until] of this.safeUntil) if (now > until || !this.players.has(id)) this.safeUntil.delete(id);
    if (this.glowUntil && (now > this.glowUntil || !chief?.woods)) { this.glowUntil = 0; const p = [...this.players.values()].find((o) => o.guardian); if (p) this.broadcast({ t: 'glow', id: p.id, ms: 0 }); }
  }
  /** The people in the woods as the animals see them. Nothing hunts the Guardian, whoever is being carried out, or anyone the Watcher has pinned. */
  private guests(now: number): (Guest & Prey)[] {
    const chief = this.chief(), here = (p: Player, r: number) => !!chief?.woods && Math.hypot(chief.x - p.x, chief.z - p.z) <= r;
    return [...this.players.values()].filter((p) => p.woods && !this.waking.has(p.id) && !this.pins.get(p.id)?.watcher).map((p) => ({
      id: p.id, x: p.x, z: p.z, gaze: p.gaze, lantern: p.lantern, calm: p.calm || !!p.guardian, busy: p.busy, speed: p.speed, torch: this.camp.brand(p.id), guarded: here(p, GUARD.near),
      safe: now < this.glowUntil && here(p, GUARD.light) ? { x: chief!.x, z: chief!.z, r: GUARD.light } : this.safeUntil.has(p.id) ? { x: p.x, z: p.z, r: GUARD.light } : undefined,
    }));
  }
  private tickBuses(now: number) {
    const { buses } = this, all = [...this.players.values()], onFoot = all.filter((p) => !p.woods && !buses.seats.has(p.id)), wasMoving = buses.moving;
    for (const ev of buses.tick(now, this.office.clock(), onFoot)) {
      if (ev.e === 'horn') this.broadcast({ t: 'horn', bus: ev.bus }, (p) => !p.woods);
      if (ev.e === 'led') { const p = this.players.get(ev.id)!; p.anim = ANIM.walk; place(p, ev.x, 0, ev.z, p.yaw); }
      if (ev.e === 'edge') for (const id of ev.ids) if (!this.arriving.has(id)) { this.arriving.set(id, now + WAKE_MS); send(this.players.get(id)!.ws, { t: 'edge' }); }
    }
    if (buses.moving && !wasMoving) {
      for (const p of all) if (p.riding) send(p.ws, { t: 'info', message: RIDE_CARE });
      if (this.race.phase === 'lobby') { for (const id of this.race.ids) { this.race.quit(id); const p = this.players.get(id); if (p) send(p.ws, { t: 'info', message: BUS_ON_ROAD }); } }
    }
    for (const [id, at] of this.arriving) {
      const p = this.players.get(id);
      if (p && now < at) continue;
      this.arriving.delete(id);
      if (p) this.toGate(p);
    }
    for (const id of buses.seats.keys()) { const p = this.players.get(id)!, at = buses.placeOf(id); if (at) Object.assign(p, at, { anim: ANIM.idle }); }
    const rows = buses.news(now);
    if (rows) this.broadcast({ t: 'bus', rows }, (p) => !p.woods);
    this.tellSeats();
    buses.stand();
  }
  private tellSeats() {
    if (this.buses.changed) this.broadcast({ t: 'seats', rows: this.buses.seated() });
    this.buses.changed = false;
  }
  /** Off the bus at the end of the ride: at the Main Gate, still let in. */
  private toGate(p: Player) {
    this.leaveBus(p);
    const gate = ZONES.find((z) => z.id === 'main-gate')!;
    place(p, gate.x + (Math.random() - 0.5) * 3, 0, gate.z + (Math.random() - 0.5) * 3, gate.yaw + Math.PI);
  }
  /** Remembered with their purse, for when a connection drops or the server starts again. */
  sit(p: Player, bus: 0 | 1, seat: number) {
    const no = this.buses.sit(p, bus, seat, this.office.hour());
    if (no) return send(p.ws, { t: 'info', message: no });
    this.ride(p, false);
    this.setDown(p);
    this.futsal.leave(p.id);
    this.keepSeat(p);
  }
  keepSeat(p: Player) {
    const purse = this.office.bank.purse(p.who, this.office.now()), at = this.buses.seats.get(p.id);
    if (at) purse.seat = { ...at, day: istDay(this.office.hour()), room: this.name };
    else delete purse.seat;
    this.office.bank.spent();
  }
  leaveBus(p: Player) {
    const sat = this.buses.seats.has(p.id);
    this.buses.leave(p.id); // on foot too: whoever travels away is no longer led aside
    if (!sat) return;
    this.tellSeats(); // before they are placed elsewhere, or their own screen would put them back on the seat
    this.arriving.delete(p.id);
    this.keepSeat(p);
  }
  private tickFees(now: number) {
    for (const { id, e } of this.fees.tick(now, this.players)) {
      const p = this.players.get(id)!;
      send(p.ws, { t: 'fee', e });
      if (e !== 'receipt') continue;
      this.award(p, 'fees');
      p.fees = true;
      this.broadcast({ t: 'paid', id });
    }
    const state = this.fees.changed ? JSON.stringify({ t: 'fees', ...this.fees.state() } satisfies ServerMessage) : undefined;
    this.fees.changed = false;
    for (const p of this.players.values()) {
      const was = p.nearFees;
      p.nearFees = FeeHall.near(p);
      if (p.nearFees && (state || !was)) p.ws.send(state ?? JSON.stringify({ t: 'fees', ...this.fees.state() }));
    }
  }
  private tickShops(now: number) {
    for (const { order, e } of this.counters.tick(now, this.players)) {
      const p = this.players.get(order.id)!;
      if (e === 'ready') this.handOver(p, order, now);
      else send(p.ws, { t: 'info', message: 'You walked away, so your order was dropped. No coins were taken.' });
    }
    for (const { id, e } of this.ice.tick(now, 1 / TICK_HZ, this.players)) {
      const p = this.players.get(id);
      if (!p) continue;
      this.give(p, undefined);
      send(p.ws, { t: 'info', message: e === 'melted' ? 'Your ice block has melted' : 'Ice may not go there, so you left it behind' });
    }
    for (const shop of this.counters.changed) this.broadcast(this.counterNow(shop, now), (p) => !p.woods);
    this.counters.changed.clear();
    if (this.ice.changed) this.broadcast({ t: 'ice', blocks: this.ice.rows(now) }, (p) => !p.woods);
    this.ice.changed = false;
  }
  private counterNow(shop: (typeof SHOPS)[number]['id'], now: number): ServerMessage { return { t: 'counter', shop, line: this.counters.lines[shop].map((o) => [o.id, o.item]), ms: Math.round(this.counters.left(shop, now)) }; }
  /** What someone who came onto the campus has to know about the shops. */
  welcomeToShops(p: Player) {
    const now = performance.now();
    for (const { id } of SHOPS) send(p.ws, this.counterNow(id, now));
    send(p.ws, { t: 'ice', blocks: this.ice.rows(now) });
    send(p.ws, { t: 'bus', rows: this.buses.rows() });
    send(p.ws, { t: 'seats', rows: this.buses.seated() });
  }
  tellPurse(p: Player) { const { coins, own } = this.office.bank.purse(p.who, this.office.now()); send(p.ws, { t: 'wallet', coins, own }); }
  /** Into their hands, or out of them. What they held before is in their bag, eaten, or on the ground. */
  give(p: Player, goods: Goods | undefined) {
    p.goods = goods;
    p.shared.clear();
    this.keepGoods(p);
    this.broadcast({ t: 'goods', id: p.id, goods: goods ?? null });
  }
  /** Remembers what they hold, for when their connection drops. */
  keepGoods(p: Player) {
    const purse = this.office.bank.purse(p.who, this.office.now());
    if (p.goods) purse.goods = { ...p.goods };
    else delete purse.goods;
    this.office.bank.spent();
  }
  /** Why they cannot have it, or undefined. */
  refuse(p: Player, item: ItemId): string | undefined {
    const { shop, price, kind } = itemOf(item), purse = this.office.bank.purse(p.who, this.office.now()), held = p.goods && itemOf(p.goods.item).kind;
    if (kind !== 'wear' && kind !== 'poster' && (held === 'food' || held === 'block')) return 'Your hands are full. Finish that or put it down first.';
    if ((kind === 'keep' || kind === 'wear') && item !== 'print-photo' && purse.own.includes(item)) return 'You have that already. It is in your bag.';
    if (item === 'print-fee' && !p.fees) return 'Get your receipt at the Fee Counter in A-Block first';
    if (item === 'block' && this.ice.blocks.length + this.counters.waiting('block') >= MOST_BLOCKS) return `There are ${MOST_BLOCKS} ice blocks on campus already. Wait for one to melt.`;
    if (purse.coins < price) return `That costs ${price} coins and you have ${purse.coins}. You get more every day.`;
    return atCounter(shop, p.x, p.z, 1.5) ? undefined : 'Come closer to the counter';
  }
  /** Takes the coins and gives the thing, in one step that nothing can come between. */
  private handOver(p: Player, { item, text }: Order, now: number) {
    const no = this.refuse(p, item), { price, kind, left } = itemOf(item), purse = this.office.bank.purse(p.who, this.office.now());
    if (no) return send(p.ws, { t: 'info', message: no });
    if (kind === 'poster' && !this.office.post(p, text!, true)) return;
    purse.coins -= price;
    if ((kind === 'keep' || kind === 'wear') && !purse.own.includes(item)) purse.own.push(item);
    this.office.bank.spent();
    if (kind === 'block') { this.ride(p, false); this.ice.give(p, now); }
    if (kind === 'wear') this.wear(p, { ...p.look, [item]: item });
    else if (kind !== 'poster') this.give(p, { item, ...(left && { left }) });
    this.tellPurse(p);
  }
  /** Ice stays behind when they leave the ground: on a scooter, by fast travel, or into the woods. */
  setDown(p: Player) {
    if (p.goods?.item !== 'block') return;
    this.ice.down(p.id);
    this.give(p, undefined);
  }
  /** One piece less on the plate of `from`, eaten by `p`. */
  eat(p: Player, from: Player) {
    const { item, left = 0 } = from.goods!;
    this.broadcast({ t: 'bite', id: p.id, item }, (o) => !o.woods);
    if (left <= 1) return this.give(from, undefined);
    from.goods = { item, left: left - 1 };
    this.keepGoods(from);
    this.broadcast({ t: 'goods', id: from.id, goods: from.goods });
  }
  campNow(): ServerMessage { return { t: 'camp', camp: { ...this.camp.state(performance.now()), voice: this.voice?.ids ?? null } }; }
  /** Only people in the woods hear about the camp. */
  tellCamp() { this.broadcast(this.campNow(), (p) => p.woods); }
  /** Does what the camp decided. */
  campEvents(mod?: Moderation) {
    for (const ev of this.camp.events.splice(0)) {
      const p = this.players.get(ev.id);
      if (!p) continue;
      if (ev.e === 'place') { p.anim = ANIM.idle; place(p, ev.x, CAMP.y, ev.z, ev.yaw); } // their last step may have been a run
      if (ev.e === 'award') this.award(p, ev.feat);
      if (ev.e === 'deed') this.broadcast({ t: 'deed', id: ev.id, what: ev.what, n: ev.n }, (o) => o.woods && !(ev.what === 'react' && mod?.ignores(o.who, p.who)));
    }
  }
  /** The only way to earn XP: the server saw it happen. */
  award(p: Player, feat: Feat, lapMs?: number) {
    if (!this.profiles || !p.key || p.guardian) return; // nothing earned with powers
    const now = Date.now(), { level, levelUp } = this.profiles.award(p.key, p, feat, now, lapMs);
    send(p.ws, { t: 'progress', progress: this.profiles.progress(p.key, now) });
    const coins = this.office.bank.challengeCoins(p.key, now);
    if (coins) { this.tellPurse(p); send(p.ws, { t: 'info', message: `Challenge done: ${coins} Campus Coins for you` }); }
    if (!levelUp) return;
    p.level = level;
    this.broadcast({ t: 'level', id: p.id, level });
  }
  /** Animals, scares and lanterns. Costs nothing while nobody is in there. */
  private tickWoods(now: number) {
    const people = [...this.players.values()].filter((p) => p.woods), dt = 1 / TICK_HZ;
    for (const p of people) {
      p.speed = Math.hypot(p.x - p.wasAt[0], p.z - p.wasAt[1]) / dt;
      p.wasAt = [p.x, p.z];
    }
    for (const [id, at] of this.waking) {
      const p = this.players.get(id);
      if (p?.woods && now < at) continue;
      this.waking.delete(id);
      if (p?.woods) place(p, TO_CAMPUS.x, 0, TO_CAMPUS.z, TO_CAMPUS.yaw);
    }
    const { changed, lit, timers, won } = this.light.tick(now, dt, people);
    const chief = this.chief(), wake = (id: number) => { send(this.players.get(id)!.ws, { t: 'woken' }); this.waking.set(id, now + WAKE_MS); };
    this.tickPins(now, chief, wake);
    if (!people.length) { this.hunt.tick(now, dt, [], [], false); this.fear.tick(now, dt, []); return; }
    for (const { id, ms } of timers) send(this.players.get(id)!.ws, { t: 'lighting', ms });
    if (lit.length) this.fear.lit();
    if (won) this.won(people, won, now);
    if (changed) this.broadcast({ t: 'light', light: this.light.state(now) }, (p) => p.woods);
    this.wildlife.tick(now, dt, people);
    this.fear.herdNear = ({ x, z, gaze }) => this.wildlife.animals.some((a) => (a.kind === 'stag' || a.kind === 'doe') && Math.hypot(a.x - x, a.z - z) < 24 && Math.cos(Math.atan2(a.x - x, a.z - z) - gaze) > 0.6);
    const guests = this.guests(now), was = this.fear.watcher && { ...this.fear.watcher };
    const scares = this.fear.tick(now, dt, guests.filter((g) => !this.pins.has(g.id)), !!this.hunt.hunter);
    this.hunted(this.hunt.tick(now, dt, guests, this.light.lanterns.filter((l) => l.lit), !!this.fear.watcher || [...this.pins.values()].some((p) => p.watcher)), now, chief, wake);
    for (const o of scares) {
      if (o.e === 'woken') { this.caught(o.id, now, chief, wake, was ? [round(was.x), round(was.z), round(was.yaw)] : undefined); continue; }
      const to = new Set(o.to);
      if (o.e === 'hush') {
        this.wildlife.hush(now + o.ms + 12_000);
        this.broadcast({ t: 'hush', ms: o.ms }, (p) => to.has(p.id));
        continue;
      }
      // The deer look past the player, at whatever is behind them.
      if (o.kind === 'deer') { const p = this.players.get(o.to[0]!)!; this.wildlife.stare(p.x - Math.sin(p.gaze) * 9, p.z - Math.cos(p.gaze) * 9, now + 7000); }
      this.broadcast({ t: 'scare', kind: o.kind, x: round(o.x), z: round(o.z) }, (p) => to.has(p.id));
    }
    if (now < this.wildAt) return;
    this.wildAt = now + WILD_EVERY;
    const rows = this.wildlife.rows(), w = this.fear.watcher, watcher = w ? [round(w.x), round(w.z), round(w.yaw)] as [number, number, number] : [...this.pins.values()].find((p) => p.watcher)?.watcher ?? null;
    // The Watcher is hidden from anyone at the camp; a hunter stops at its edge, and is seen from there.
    const hunter = this.hunt.row(now);
    for (const p of people) send(p.ws, { t: 'wild', rows, watcher: p.calm || !mayScare(p.x, p.z) ? null : watcher, hunter: p.calm && !p.guardian ? null : hunter });
  }
  private hunted(events: ReturnType<HunterDirector['tick']>, now: number, chief: Player | undefined, wake: (id: number) => void) {
    for (const o of events) {
      if (o.e === 'howl') {
        const to = new Set(o.to);
        this.wildlife.hush(now + o.ms + 12_000);
        this.broadcast({ t: 'hush', ms: o.ms }, (p) => to.has(p.id));
        this.broadcast({ t: 'hunt', e: 'howl', x: round(o.x), z: round(o.z) }, (p) => to.has(p.id) || (!!p.guardian && p.woods));
        continue;
      }
      const p = this.players.get(o.id);
      if (!p) continue; // left in the middle of it
      if (o.e === 'woken') wake(p.id);
      if (o.e === 'pinned') this.caught(p.id, now, chief, wake);
      if (o.e === 'chase') send(p.ws, { t: 'hunt', e: 'chase', by: o.by });
      if (o.e === 'flinch') { this.camp.flared(p.id); this.tellCamp(); }
      if (o.e !== 'survived') continue;
      send(p.ws, { t: 'hunt', e: 'survived' });
      if (!this.profiles || !p.key) continue;
      this.award(p, 'hunt');
      this.profiles.survived(p.key);
      send(p.ws, { t: 'progress', progress: this.profiles.progress(p.key, Date.now()) });
    }
  }
  /** Everyone who has been there for a minute shares in it. */
  private won(people: Player[], { ms, group }: { ms: number; group: boolean }, now: number) {
    for (const p of people) {
      if (now - p.cameAt < Math.min(60_000, ms)) continue;
      p.survivor = istDay(Date.now());
      this.broadcast({ t: 'survivor', id: p.id, day: p.survivor });
      if (!this.profiles || !p.key || p.guardian) continue;
      this.award(p, 'light');
      const first = this.profiles.lit(p.key, ms, group);
      p.lights++;
      if (first) this.wear(p, { ...p.look, lantern: 'lantern-green' });
      send(p.ws, { t: 'progress', progress: this.profiles.progress(p.key, Date.now()) });
    }
  }
  /** What someone who just came in has to know. */
  welcomeToWoods(p: Player) {
    if (this.light.lanterns.length) send(p.ws, { t: 'light', light: this.light.state(performance.now()) });
  }
  wear(p: Player, look: Player['look']) {
    p.look = look;
    if (p.key) this.profiles?.wear(p.key, p, look);
    this.broadcast({ t: 'look', id: p.id, look });
  }
  private tickRace(now: number) {
    const was = this.race.phase;
    if (!this.race.tick(now, this.players)) return;
    const { phase } = this.race;
    this.race.ids.forEach((id, i) => {
      const p = this.players.get(id);
      if (!p || phase === was) return;
      if (phase === 'countdown') {
        const { x, z } = gridSpot(i);
        this.trials.cancel(id);
        place(p, x, 0, z, START.yaw);
      }
      if (phase === 'running') {
        this.trials.begin(p, now);
        send(p.ws, { t: 'lap', event: 'start', next: 0, ms: 0 });
      }
    });
    this.broadcast({ t: 'race', race: this.race.state(now) });
  }
  /** Feeds an accepted position to the lap clock. */
  lap(p: Player, now: number) {
    const ev = this.trials.move(p, now, !p.guardian);
    if (!ev) return;
    if (ev.e === 'start') return send(p.ws, { t: 'lap', event: 'start', next: 0, ms: 0 });
    if (ev.e === 'void') return this.voidLap(p, ev.reason);
    if (ev.e === 'gate') {
      this.race.reached(p.id, ev.next);
      return send(p.ws, { t: 'lap', event: 'gate', next: ev.next, ms: ev.ms });
    }
    if (this.race.finish(p.id, ev.ms, now)) this.award(p, 'race');
    this.award(p, 'lap', ev.ms);
    send(p.ws, { t: 'lap', event: 'finish', next: 0, ms: ev.ms });
    if (!ev.record) return;
    this.profiles?.setRecord(this.trials.record!);
    this.broadcast({ t: 'record', record: this.trials.record! });
  }
  voidLap(p: Player, message: string) {
    this.race.quit(p.id);
    send(p.ws, { t: 'lap', event: 'void', next: 0, ms: 0, message });
  }
  /** Getting on or off. Getting off gives up any lap or race. */
  ride(p: Player, on: boolean) {
    if (p.riding === on) return;
    if (on) this.setDown(p);
    p.riding = on;
    if (!on) {
      const lost = this.trials.cancel(p.id);
      if (lost) this.voidLap(p, 'Lap cancelled');
      else this.race.quit(p.id);
    }
    send(p.ws, { t: 'ride', on });
  }
  private tickFutsal(now: number) {
    const { changed, events } = this.futsal.tick(now, this.players), near = (p: Player) => p.nearPitch;
    const state = (): ServerMessage => ({ t: 'futsal', futsal: this.futsal.state(now) });
    for (const p of this.players.values()) {
      const was = p.nearPitch, played = p.playing;
      p.playing = this.futsal.members.has(p.id);
      p.nearPitch = Math.hypot(p.x - PITCH.x, p.z - PITCH.z) < FUTSAL_RANGE;
      // Someone who left the match by going far away still has to hear that they are out of it.
      if (p.nearPitch ? !was && !changed : played && !p.playing) send(p.ws, state());
    }
    if (changed) this.broadcast(state(), near);
    for (const ev of events) {
      if (ev.e === 'kick') this.broadcast({ t: 'futsal:kick', id: ev.id }, near);
      if (ev.e === 'goal') {
        this.broadcast({ t: 'futsal:goal', id: ev.id, name: ev.name, team: ev.team, own: ev.own }, near);
        const scorer = this.players.get(ev.id); // bots are not players
        if (scorer && !ev.own) this.award(scorer, 'goal');
      }
      if (ev.e === 'end') for (const { id, team, ms } of ev.players) {
        const p = this.players.get(id);
        if (!p || ms < MATCH_MIN_MS) continue;
        this.award(p, 'match');
        if (team === ev.winner) this.award(p, 'win');
      }
    }
    if (!this.futsal.humans.length) return;
    const [x, y, z] = this.futsal.ballAt();
    const bots = this.futsal.bots().map(([id, ...r]) => [id, ...r.map((n) => round(n ?? 0))] as SnapRow);
    this.broadcast({ t: 'futsal:snap', time: Math.round(now), ball: [round(x), round(y), round(z)], bots }, near);
  }
}

const atFire = (p: Player) => p.woods && atCamp(p);
const round = (n: number) => Math.round(n * 100) / 100;
const send = (ws: WebSocket, msg: ServerMessage) => ws.send(JSON.stringify(msg));
const publicInfo = ({ id, name, badge, hostel, color, hair, skin, x, y, z, yaw, anim, riding, level, look, woods, lantern, survivor, pass, fees, goods, guardian }: Player, to: Player): PlayerInfo => ({ ...(goods && { goods }), ...(guardian && { guardian }), id, name, badge, hostel, color, hair, skin, ...(woods === to.woods ? { x, y, z } : { x: 0, y: 0, z: 0 }), yaw, anim, riding, level, look, ...(survivor && { survivor }), woods, lantern, ...(pass && { pass }), ...(fees && { fees }) });

/** Speed and wall check. The radius is smaller than the client's so rounded corners are not rejected. */
function legalMove(p: Player, x: number, y: number, z: number): boolean {
  const woods = inWoods(p.x), floor = woods ? woodsHeight(x, z) : 0, stride = !woods && performance.now() < p.strideUntil;
  if (y < floor - (woods ? 0.6 : 0) || y > floor + MAX_Y + (stride ? GUARD.rise : 0)) return false;
  if (!p.pass && !inYard(x, z)) return false; // the yard is a rectangle, so no straight move cuts a corner
  const dist = Math.hypot(x - p.x, z - p.z);
  const road = onRoad(x, z, 1.2) || onRoad(p.x, p.z, 1.2);
  if (!p.limits.travel.take(dist / (p.goods?.item === 'block' ? CARRY_SPEED : woods ? WOODS_SPRINT : !p.riding ? SPRINT_SPEED * (stride ? GUARD.run : 1) : road ? SCOOTER.road : SCOOTER.grass))) return false;
  if (p.riding && (onPitch(x, z) || inFeeHall(x, z))) return false;
  const steps = Math.max(1, Math.ceil(dist / 0.3));
  for (let i = 1; i <= steps; i++)
    if (isBlocked(p.x + ((x - p.x) * i) / steps, p.z + ((z - p.z) * i) / steps, Math.max(y, p.y), 0.15)) return false;
  return true;
}

/** Out of the camp and its voice chat. True if others should hear about it. */
function leaveCamp({ room, id }: Player) {
  const spoke = room.voice?.leave(id) ?? false;
  return room.camp.leave(id, performance.now()) || spoke;
}

function place(p: Player, x: number, y: number, z: number, yaw: number) {
  if (Math.hypot(x - p.x, z - p.z) > 3) p.room.setDown(p);
  const woods = inWoods(x), crossed = woods !== p.woods;
  Object.assign(p, { x, y, z, yaw, woods, seq: p.seq + 1, wasAt: [x, z] });
  if (crossed && woods) Object.assign(p, { cameAt: performance.now(), gaze: yaw });
  // Said before the move itself, so nobody is drawn in the wrong place.
  if (crossed) {
    p.room.broadcast({ t: 'place', id: p.id, woods });
    if (!woods && leaveCamp(p)) p.room.tellCamp();
    if (woods) send(p.ws, p.room.campNow());
  }
  send(p.ws, { t: 'correct', seq: p.seq, x, y, z, yaw });
  if (crossed && woods) p.room.welcomeToWoods(p);
  if (crossed && !woods) p.room.welcomeToShops(p);
}

/** Through the Back Gate, either way. Scooters, matches and races stay on campus. */
function cross(p: Player) {
  const { x, z, yaw } = p.woods ? TO_CAMPUS : TO_WOODS, side = (Math.random() - 0.5) * 2;
  p.room.futsal.leave(p.id);
  p.room.ride(p, false);
  // Both ways out of the gate leave room to the sides, so a group does not land in one stack.
  const at = { x: x + Math.cos(yaw) * side, z: z - Math.sin(yaw) * side };
  place(p, at.x, p.woods ? 0 : woodsHeight(at.x, at.z), at.z, yaw);
}

interface Options {
  port?: number;
  /** Nobody is asked for a card. For tests of everything behind the gate. */
  openGate?: boolean;
  timings?: typeof RUSH_TIMINGS;
  /** Built web app to serve next to the game, so one address is enough. */
  webDir?: string;
  /** Public address of the site, such as https://example.org. */
  siteUrl?: string;
  /** Where the main room's noticeboard is kept between restarts. */
  noticesFile?: string;
  /** Where the main room's player progress is kept. */
  profilesFile?: string;
  /** Lets its holder moderate. Without it nobody is an admin. */
  adminKey?: string;
  /** Makes its holder the Guardian. Without it nobody can be. */
  ownerKey?: string;
  /** Bans and reports are kept here between restarts. */
  bansFile?: string;
  /** How many people the Guardian saved, and the day of the last free momos. */
  guardianFile?: string;
  reportsFile?: string;
  /** A header the host in front always writes itself, with the visitor's address. Leave it out when nothing is in front. */
  addressHeader?: string;
  /** The TURN server that voice chat goes through. */
  turn?: Turn | undefined;
  /** Without one, let people in voice connect to each other directly, which shows them each other's internet address. For development only. */
  directVoice?: boolean;
  /** Real time, for tests. */
  now?: () => number;
  /** Let anyone set the campus clock. For development only. */
  devClock?: boolean;
  /** Told how long each tick took, in ms. Used by test/load.ts. */
  onTick?: (ms: number) => void;
}

export function startServer({ port = 8787, timings = RUSH_TIMINGS, webDir, siteUrl, noticesFile, profilesFile, adminKey, ownerKey, guardianFile, bansFile, reportsFile, addressHeader, turn, directVoice, openGate, now: realNow = Date.now, devClock, onTick }: Options = {}) {
  /** Set by hand while developing: the campus clock read `from` at real time `at`. What is saved by the day keeps to real time. */
  let warp: { from: number; at: number; speed: number } | undefined;
  const clock = (): ClockState => { const now = realNow(); return warp ? { now: warp.from + (now - warp.at) * warp.speed, speed: warp.speed } : { now, speed: 1 }; };
  const rooms = new Map<string, Room>();
  const saved = noticesFile ? loadNotices(noticesFile).slice(0, MAX_NOTICES) : [];
  const mod = new Moderation(bansFile, reportsFile), addresses = new Addresses(), powers = new Powers(guardianFile);
  let nextId = Math.max(mod.lastId, ...saved.map((n) => n.id)) + 1;
  const profiles = new Profiles(profilesFile);
  const voice = !!turn || !!directVoice, letIn = (key: string, pass: Pass) => profiles.letIn(key, pass, Date.now()), main = new Room(MAIN_ROOM, timings, voice, letIn, office(), profiles);
  if (saved.length) main.notices = saved;
  rooms.set(MAIN_ROOM, main);
  function office(): Office { return { bank: profiles, powers, hour: () => clock().now, clock, now: realNow, post }; }
  function maySay(p: Player, text: string): boolean {
    if (mod.silenced.has(p.who)) send(p.ws, { t: 'error', code: 'silenced', message: 'An admin has muted you' });
    else if (isAbusive(text)) send(p.ws, { t: 'error', code: 'words', message: `That ${NOT_ALLOWED}` });
    else return true;
    return false;
  }
  function post(p: Player, text: string, poster?: true): boolean {
    if (!maySay(p, text)) return false;
    const { room } = p;
    room.notices = [{ id: nextId++, author: p.name, badge: p.badge, text, at: Date.now(), ...(poster && { poster }) }, ...room.notices].slice(0, MAX_NOTICES);
    if (noticesFile && room.name === MAIN_ROOM) saveNotices(noticesFile, room.notices);
    room.broadcast({ t: 'notices', notices: room.notices });
    return true;
  }
  /** Takes a player out of their room. Safe to call twice. */
  const drop = (p: Player) => {
    const { room, id, key, who, woods, x, y, z, yaw, pass } = p;
    if (!room.players.delete(id)) return;
    if (owner === p) owner = undefined;
    const now = Date.now();
    for (const [k, { until }] of room.lostInWoods) if (until < now) room.lostInWoods.delete(k);
    const seat = room.camp.seatOf(id);
    if (woods && key) room.lostInWoods.set(key, { x, y, z, yaw, pass, ...(seat >= 0 && besideSeat(seat)), until: now + WOODS_MEMORY_MS });
    room.counters.remove(id); // nothing was paid yet
    if (room.ice.carriedBy(id)) room.ice.take(id); // the coins come back when they do
    room.buses.leave(id); // the seat itself is remembered with their purse
    room.futsal.leave(id);
    room.trials.cancel(id);
    room.race.quit(id);
    if (leaveCamp(p)) room.tellCamp();
    if (!key) { mod.forget(who); profiles.forget(who); }
    room.broadcast({ t: 'left', id });
    // The default room keeps its notices while the server runs.
    if (!room.players.size && room.name !== MAIN_ROOM) rooms.delete(room.name);
  };
  /** Says why, then ends the visit. */
  const dismiss = (p: Player, code: 'replaced' | 'kicked' | 'banned', message: string) => {
    send(p.ws, { t: 'error', code, message });
    drop(p);
    p.ws.close();
  };
  /** The one Guardian there can be, and whether they last chose the Guardian look, which outlives a dropped connection. */
  let owner: Player | undefined, grand = true;
  const isAdmin = (p: Player) => p.admin || p.owner;
  const show = (p: Player, on: boolean) => {
    if (!!p.guardian === on) return;
    if (on) p.guardian = true; else delete p.guardian;
    p.room.broadcast({ t: 'guardian', id: p.id, on });
    if (on) p.room.tellPowers(p);
  };
  const resign = (p: Player, message?: string) => {
    if (owner !== p) return;
    owner = undefined;
    p.owner = false;
    show(p, false);
    send(p.ws, { t: 'owner', on: false, look: false, ...(message && { message }) });
  };
  const crown = (p: Player) => {
    if (owner && owner !== p) resign(owner, 'You logged in as the Guardian somewhere else');
    owner = p;
    p.owner = true;
    show(p, grand);
    // For this visit only, and not remembered: the next one without a login shows a card like everyone else.
    if (!p.pass) { p.pass = { card: 'college' }; p.room.broadcast({ t: 'gate', id: p.id, e: 'in', pass: p.pass }); }
    send(p.ws, { t: 'owner', on: true, look: grand, ...(p.key && { pass: makePass(ownerKey!, p.key, realNow()) }) });
    send(p.ws, { t: 'reports', reports: mod.list(), all: true });
  };
  const everyone = () => [...rooms.values()].flatMap((r) => [...r.players.values()]);
  /** Tells `p` which of the people here they have muted for themselves. */
  const tellMuted = (p: Player) => send(p.ws, { t: 'muted', ids: [...p.room.players.values()].filter((o) => mod.ignores(p.who, o.who)).map((o) => o.id) });
  /** Everyone still in voice hangs up on whoever is no longer listed. */
  const cutVoice = ({ room, id }: Player) => { if (room.voice?.leave(id)) room.tellCamp(); };
  const tellAdmins = (report: Report) => { for (const o of everyone()) if (isAdmin(o)) send(o.ws, { t: 'reports', reports: [report], all: false }); };
  const moderate = (p: Player, { act, id }: Extract<Client, { t: 'admin' }>) => {
    const { room } = p, done = (message: string) => send(p.ws, { t: 'info', message });
    if (!isAdmin(p)) return send(p.ws, { t: 'error', code: 'denied', message: 'Only an admin can do that' });
    if (act === 'delete') {
      room.notices = room.notices.filter((n) => n.id !== id);
      if (noticesFile && room.name === MAIN_ROOM) saveNotices(noticesFile, room.notices);
      room.broadcast({ t: 'notices', notices: room.notices });
      return done('Notice deleted');
    }
    // Someone who was reported and left can still be muted or banned.
    const target = room.players.get(id), who = target?.who ?? mod.reported(id), here = everyone().filter((o) => o.who === who);
    if (!who) return done('That player has left');
    if (who === p.who) return done('That is you');
    if (act === 'mute' || act === 'unmute') {
      if (act === 'mute') { mod.silenced.add(who); here.forEach(cutVoice); } else mod.silenced.delete(who);
      return done(act === 'mute' ? 'Muted for everyone' : 'Can chat again');
    }
    if (act === 'kick' && !here.length) return done('That player has left');
    if (act === 'ban') mod.ban(who, Date.now());
    for (const o of here) dismiss(o, act === 'ban' ? 'banned' : 'kicked', act === 'ban' ? 'An admin has banned you for 24 hours' : 'An admin has removed you from the campus');
    done(act === 'ban' ? 'Banned for 24 hours' : 'Removed');
  };
  const tellTime = () => { for (const room of rooms.values()) room.broadcast({ t: 'clock', clock: clock() }); };
  const http = createServer(serveFolder(webDir, siteUrl && new URL(siteUrl).origin));
  const wss = new WebSocketServer({
    server: http, path: '/ws', maxPayload: 9000, // a call offer is the longest message
    verifyClient: ({ req }, answer) => {
      const ip = clientAddress(req, addressHeader);
      if (!addresses.connect(ip)) return answer(false, 429, 'Too many connections');
      req.socket.once('close', () => addresses.close(ip));
      answer(true);
    },
  });
  const alive = new WeakSet<WebSocket>();

  wss.on('connection', (ws, req) => {
    const ip = clientAddress(req, addressHeader);
    let player: Player | undefined;
    const messages = new Limiter(80, 1000);
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', () => ws.terminate());

    ws.on('message', (raw) => {
      if (!messages.take()) return;
      if (player && !player.room.players.has(player.id)) return; // replaced by a newer connection
      let json: unknown;
      try {
        json = JSON.parse(raw.toString());
      } catch {
        return send(ws, { t: 'error', code: 'invalid', message: 'Not valid JSON' });
      }
      const parsed = ClientMessage.safeParse(json);
      if (!parsed.success) return send(ws, { t: 'error', code: 'invalid', message: 'Message not accepted' });
      const m = parsed.data;

      if (m.t === 'ping') return send(ws, { t: 'pong', ts: m.ts });
      if (!player) {
        if (m.t !== 'join') return;
        if (!addresses.join(ip)) return send(ws, { t: 'error', code: 'rate', message: 'Too many people are joining from your network. Try again in a minute.' });
        if (isAbusive(m.name, true)) return send(ws, { t: 'error', code: 'name', message: `That name ${NOT_ALLOWED}` });
        // The badge is free text to a changed client.
        if (isReserved(m.name) || isReserved(m.badge)) return send(ws, { t: 'error', code: 'name', message: 'Guardian, Owner and Admin cannot be used in a name' });
        const key = m.token && hashToken(m.token), now = Date.now();
        if (key && mod.banned(key, now)) return send(ws, { t: 'error', code: 'banned', message: 'You are banned for now. Bans last 24 hours.' });
        let room = rooms.get(m.room);
        if (!room) rooms.set(m.room, (room = new Room(m.room, timings, voice, letIn, office())));
        // Same person twice: the newest connection wins.
        for (const old of room.players.values()) if (key && old.key === key) dismiss(old, 'replaced', 'You joined from another tab or device');
        rooms.set(room.name, room); // in case that emptied it
        if (room.players.size >= MAX_PLAYERS) return send(ws, { t: 'error', code: 'full', message: 'This room is full' });
        const known = key ? profiles.join(key, m, now) : { level: 1, look: {}, hostel: m.hostel, lights: 0, survivor: undefined, fees: false };
        const gate = ZONES.find((z) => z.id === 'main-gate')!, back = key ? room.lostInWoods.get(key) : undefined;
        if (key) room.lostInWoods.delete(key);
        const spot = back && back.until > now ? back : { x: gate.x + (Math.random() - 0.5) * 3, y: 0, z: gate.z + (Math.random() - 0.5) * 3, yaw: 0 };
        const id = nextId++, came = back && spot === back; // whoever dropped out of the woods was inside already, even if midnight has passed
        const pass = openGate ? { card: 'college' as const } : came ? back.pass : key ? profiles.passOf(key, now) : undefined;
        player = {
          id, name: m.name, badge: m.badge, hostel: known.hostel, color: m.color, hair: m.hair, skin: m.skin, level: known.level, look: known.look, key, who: key ?? `#${id}`, admin: false, owner: false, strideUntil: 0, shared: new Set(), ws, room, seq: 0,
          x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, woods: inWoods(spot.x), lantern: true, anim: 0, riding: false, survivor: known.survivor, ...(pass && { pass }), ...(known.fees && { fees: true as const }), lights: known.lights, gaze: spot.yaw, calm: true, busy: false, speed: 0, wasAt: [spot.x, spot.z], cameAt: performance.now(), nearPitch: false, nearFees: false, playing: false,
          limits: {
            chat: new Limiter(5, 10_000), notice: new Limiter(1, 15_000), emote: new Limiter(4, 2_000), teleport: new Limiter(5, 5_000),
            action: new Limiter(6, 3_000), camp: new Limiter(14, 3_000), kick: new Limiter(6, 1_000), report: new Limiter(3, 60_000), mute: new Limiter(10, 10_000), voice: new Limiter(6, 30_000), signal: new Limiter(90, 10_000),
            // Seconds of movement at top speed: 20% over real time, with a second of slack for network bursts.
            travel: new Limiter(1.2, 1000),
          },
        };
        // Back with whatever they held; only a block of ice cannot wait for them.
        const purse = profiles.purse(player.who, realNow()), kept = purse.goods, elsewhere = everyone().some((o) => o.who === player!.who);
        if (kept && !elsewhere) {
          if (kept.item !== 'block') player.goods = { ...kept };
          else { purse.coins += itemOf('block').price; delete purse.goods; profiles.spent(); }
        }
        // Back on the bus they were in, if it is still on campus. Otherwise they stand at the Main Gate, still let in.
        const sat = purse.seat;
        if (sat && !elsewhere) {
          if (sat.room === room.name && sat.day === istDay(clock().now) && room.buses.resume(player, sat, clock().now)) Object.assign(player, room.buses.placeOf(player.id));
          room.players.set(player.id, player);
          room.keepSeat(player);
        }
        for (const to of room.players.values()) if (to !== player) send(to.ws, { t: 'joined', player: publicInfo(player, to) });
        room.players.set(player.id, player);
        send(ws, {
          t: 'welcome', id: player.id, room: room.name, players: [...room.players.values()].map((p) => publicInfo(p, player!)),
          notices: room.notices, rush: room.rush.state(performance.now()),
          race: room.race.state(performance.now()), record: room.trials.record,
          board: profiles.board(now), progress: key ? profiles.progress(key, now) : null, counts: room.counts, clock: clock(),
        });
        room.tellPurse(player);
        if (kept?.item === 'block' && !elsewhere) send(ws, { t: 'info', message: `Your ice block melted while you were away, so you have your ${itemOf('block').price} coins back` });
        if (!player.woods) room.welcomeToShops(player);
        if (player.woods) room.welcomeToWoods(player);
        if (player.woods) send(ws, room.campNow());
        // Mutes outlive a visit, on both sides.
        const joined = player;
        for (const o of room.players.values()) if (o === joined || mod.ignores(o.who, joined.who)) tellMuted(o);
        if (known.hostel !== m.hostel) send(ws, { t: 'error', code: 'locked', message: `You have points for ${known.hostel} this week, so you stay there until Monday` });
        return;
      }

      const p = player, room = p.room;
      const tooFast = (message: string) => send(ws, { t: 'error', code: 'rate', message });
      /** Nothing on campus is open to someone who has not been through the gate. */
      const mustShow = () => {
        if (!p.pass) send(ws, { t: 'error', code: 'gate', message: 'Show your ID card or gate pass at the Main Gate first' });
        return !p.pass;
      };
      // From a seat you can talk, wave, eat and look things up; the rest waits until you get off.
      if (room.buses.seats.has(p.id) && ['ride', 'race', 'futsal:join', 'buy', 'gate', 'fees', 'kick', 'camp'].includes(m.t) && !(m.t === 'ride' && !m.on)) return;
      // Held on the ground: nothing but words until it is over.
      if (room.pins.has(p.id) && !['chat', 'gaze', 'busy', 'mute', 'report', 'voice', 'signal'].includes(m.t)) return;
      const powerless = () => {
        if (!p.guardian) send(ws, { t: 'error', code: 'denied', message: 'Only the Guardian can do that' });
        else if (room.chief() !== p) send(ws, { t: 'info', message: 'Powers are off during a game' });
        else return false;
        return true;
      };
      switch (m.t) {
        case 'power': {
          if (powerless() || !p.limits.action.take()) return;
          const no = (message: string) => send(ws, { t: 'info', message });
          if (m.act !== 'momos') { const why = room.power(p, m.act, m.id); if (why) no(why); return; }
          if (!powers.mayTreat(realNow())) return no('You gave everyone momos today. Again tomorrow.');
          powers.treat(realNow());
          for (const r of rooms.values()) for (const id of r.players.keys()) r.treats.add(id);
          return room.tellPowers(p);
        }
        case 'announce': {
          if (powerless()) return;
          const now = performance.now();
          if (powers.left('say', now)) return tooFast('One announcement a minute');
          if (!maySay(p, m.text)) return;
          powers.use('say', now);
          for (const r of rooms.values()) r.broadcast({ t: 'announce', name: p.name, text: m.text });
          return room.tellPowers(p);
        }
        case 'invited': {
          if (!m.yes) return void room.invited.delete(p.id);
          if (!room.invited.has(p.id) || !p.limits.teleport.take()) return;
          const why = room.come(p);
          return why ? send(ws, { t: 'info', message: why }) : undefined;
        }
        case 'gate': {
          const pass: Pass = m.card === 'visitor' ? { card: 'visitor', reason: m.reason ?? 'other' } : { card: 'college' };
          if (room.gate.show(p, pass, performance.now())) room.broadcast({ t: 'gate', id: p.id, e: 'check', pass }, (o) => !o.woods);
          return;
        }
        case 'fees': {
          const e = p.limits.action.take() ? room.fees.act(p, m.act, performance.now()) : undefined;
          return e && send(ws, { t: 'fee', e });
        }
        case 'buy': {
          if (!p.limits.action.take()) return tooFast('Slow down a little');
          const no = (message: string) => send(ws, { t: 'info', message }), { shop } = itemOf(m.item);
          if (p.woods || room.counters.has(p.id)) return;
          if (!isOpen(shop, clock().now)) return no(`Closed. Opens at ${hourText(HOURS[shop][0])}.`);
          const why = room.refuse(p, m.item);
          if (why) return no(why);
          if (m.item === 'poster') {
            if (!m.text) return no('Write something for your poster first');
            if (!maySay(p, m.text)) return;
            if (!p.limits.notice.take()) return tooFast('You can post one notice every 15 seconds');
          }
          return room.counters.add({ id: p.id, item: m.item, text: m.text });
        }
        case 'goods': {
          if (!p.goods || !p.limits.action.take()) return;
          const { kind } = itemOf(p.goods.item);
          if (m.act === 'bite') { if (kind === 'food' && !p.woods) room.eat(p, p); return; }
          if (kind === 'block') return room.setDown(p);
          return room.give(p, undefined); // things to keep are in the bag; food goes in the bin
        }
        case 'hold': {
          if (!p.limits.action.take() || (p.goods && itemOf(p.goods.item).kind !== 'keep')) return;
          if (itemOf(m.item).kind === 'keep' && profiles.purse(p.who, realNow()).own.includes(m.item)) room.give(p, { item: m.item });
          return;
        }
        case 'take': {
          const from = room.players.get(m.id);
          if (!from?.goods?.left || from === p || from.goods.item === 'cubes' || p.goods?.item === 'block' || p.woods || from.woods || Math.hypot(from.x - p.x, from.z - p.z) > REACH || !p.limits.action.take()) return;
          if (from.shared.has(p.id) || mod.ignores(from.who, p.who)) return send(ws, { t: 'info', message: 'You had one already' });
          from.shared.add(p.id);
          return room.eat(p, from);
        }
        case 'card':
          if (p.pass && p.limits.action.take()) room.broadcast({ t: 'gate', id: p.id, e: 'show', pass: p.pass }, (o) => o.woods === p.woods && !mod.ignores(o.who, p.who));
          return;
        case 'move':
          if (m.seq !== p.seq || room.camp.seatOf(p.id) >= 0 || room.buses.seats.has(p.id)) return; // sitting: standing up comes first
          room.buses.stand();
          if (!legalMove(p, m.x, m.y, m.z)) return place(p, p.x, p.y, p.z, p.yaw);
          if (room.race.phase === 'countdown' && room.race.has(p.id)) return; // held on the grid
          Object.assign(p, { x: m.x, y: m.y, z: m.z, yaw: m.yaw, anim: m.anim });
          if (p.riding) room.lap(p, performance.now());
          if (atCrossing(p.x, p.z)) cross(p);
          return;
        case 'lantern':
          if (!p.limits.action.take()) return;
          p.lantern = m.on;
          return room.broadcast({ t: 'lantern', id: p.id, on: m.on });
        case 'gaze':
          p.gaze = m.yaw;
          return;
        case 'busy':
          p.busy = m.on;
          return;
        case 'calm':
          if (m.on || p.limits.action.take()) p.calm = m.on; // asking for calm is never refused
          return;
        case 'camp':
          if (!p.woods || !p.limits.camp.take()) return;
          if (room.camp.act(p, m.act, m.n, performance.now())) room.tellCamp();
          return room.campEvents(mod);
        case 'emote':
          if (m.id > 3 && !(room.camp.partyOn() && atFire(p))) return;
          if (p.limits.emote.take()) room.broadcast({ t: 'emote', id: p.id, emote: m.id });
          return;
        case 'chat':
          if (!p.limits.chat.take()) return tooFast('Slow down a little before the next message');
          if (m.camp && !atFire(p)) return send(ws, { t: 'error', code: 'invalid', message: 'Come closer to the fire to talk to the camp' });
          if (!maySay(p, m.text)) return;
          room.camp.told(p.id);
          room.recent = [...room.recent, { id: p.id, who: p.who, name: p.name, text: m.text }].slice(-REPORT_LINES);
          return room.broadcast({ t: 'chat', id: p.id, name: p.name, text: m.text, camp: m.camp, ...(p.guardian && { guardian: true as const }) }, (o) => (!m.camp || atFire(o)) && !mod.ignores(o.who, p.who));
        case 'teleport': {
          const next = m.zoneId === BUS_STOP ? boarding(clock().now) : undefined, bus = next !== undefined && parkedPose(next);
          const zone = bus ? { ...fromBus(bus, 6.6, 3), yaw: bus.yaw - 0.72 } : TRAVEL.find((z) => z.id === m.zoneId);
          if (!zone || !p.limits.teleport.take()) return;
          if (!inYard(zone.x, zone.z) && mustShow()) return;
          // Spread arrivals out so a group does not land in one stack.
          const x = zone.x + (Math.random() - 0.5) * 3, z = zone.z + (Math.random() - 0.5) * 3;
          const free = !isBlocked(x, z, 0);
          room.futsal.leave(p.id);
          room.ride(p, false);
          room.leaveBus(p);
          place(p, free ? x : zone.x, 0, free ? z : zone.z, zone.yaw + Math.PI);
          return;
        }
        case 'bus': {
          if (p.woods || !p.limits.action.take() || mustShow()) return;
          if (m.act === 'sit') return room.sit(p, m.bus, m.seat);
          const at = room.buses.off(p.id);
          if (!at) return room.buses.seats.has(p.id) && send(ws, { t: 'info', message: 'You can get off when the bus stops' });
          room.leaveBus(p);
          return place(p, at.x, 0, at.z, at.yaw);
        }
        case 'notice':
          if (!p.limits.notice.take()) return tooFast('You can post one notice every 15 seconds');
          post(p, m.text);
          return;
        case 'futsal:join':
          if (!p.limits.action.take() || mustShow()) return;
          room.ride(p, false);
          room.setDown(p);
          if (!room.futsal.join(p, performance.now())) tooFast('Both teams are full right now');
          return;
        case 'kick':
          if (p.limits.kick.take()) room.futsal.kick(p.id, m.power, performance.now());
          return;
        case 'ride':
          if (!p.limits.action.take() || (m.on && (!(canMount(p.x, p.z) || (p.guardian && inYard(p.x, p.z))) || mustShow()))) return;
          if (m.on && !p.riding && room.buses.moving) send(ws, { t: 'info', message: RIDE_CARE });
          room.ride(p, m.on);
          return;
        case 'look':
          if (!p.limits.action.take()) return tooFast('Slow down a little');
          if (!canWear(m.look, p.level, p.lights, profiles.purse(p.who, realNow()).own)) return send(ws, { t: 'error', code: 'invalid', message: 'You have not unlocked that yet' });
          return room.wear(p, m.look);
        case 'race':
          if (!p.limits.action.take() || mustShow() || !atStart(p.x, p.z)) return;
          if (room.buses.moving && (room.race.phase === 'idle' || room.race.phase === 'lobby')) return send(ws, { t: 'info', message: BUS_ON_ROAD });
          if (room.race.enter(p, performance.now())) room.ride(p, true);
          return;
        case 'mute': {
          const other = room.players.get(m.id);
          if (!other || other === p || !p.limits.mute.take()) return;
          mod.ignore(p.who, other.who, m.on);
          return tellMuted(p);
        }
        case 'report': {
          const other = room.players.get(m.id) ?? room.recent.findLast((l) => l.id === m.id);
          if (!other || other.who === p.who) return;
          if (!p.limits.report.take()) return tooFast('You can send 3 reports a minute');
          const report: Report = { id: nextId++, at: Date.now(), playerId: m.id, name: other.name, by: p.name, room: room.name, chat: room.recent.map(({ name, text }) => ({ name, text })) };
          mod.file(report, other.who, p.who);
          tellAdmins(report);
          if (room.voice?.report(other.who, p.who)) {
            mod.barVoice(other.who, Date.now() + VOICE_BAR_MS);
            for (const o of everyone()) if (o.who === other.who) { cutVoice(o); send(o.ws, { t: 'error', code: 'voice', message: 'Several people reported you. You can join voice again in 10 minutes.' }); }
            const flag: Report = { ...report, id: nextId++, by: 'three people in voice chat', note: 'Removed from voice for 10 minutes' };
            mod.file(flag, other.who, 'voice');
            tellAdmins(flag);
          }
          return send(ws, { t: 'info', message: 'Report sent. An admin will see it.' });
        }
        case 'voice': {
          if (!p.limits.voice.take()) return tooFast('Wait a moment before joining voice again');
          if (!m.on) return cutVoice(p);
          const no = (message: string) => send(ws, { t: 'error', code: 'voice', message });
          if (!room.voice) return no('Voice chat is off on this server');
          if (!atFire(p)) return no('Come closer to the fire to join voice');
          if (mod.silenced.has(p.who)) return no('An admin has muted you');
          if (mod.voiceBarred(p.who, Date.now())) return no('Several people reported you. Try again in a few minutes.');
          if (!room.voice.join(p.id, p.who)) return no('Voice is full');
          // Before the list, so that the first call already knows how to connect.
          send(ws, { t: 'voice', servers: turn ? [turnServer(turn, Date.now())] : [], relay: !!turn });
          return room.tellCamp();
        }
        case 'signal': {
          const to = room.players.get(m.to);
          // Being listed means at the camp as of the last tick; ask again, because both may have moved since.
          if (!p.limits.signal.take() || !to || !room.voice?.joins(p.id, to.id) || !atFire(p) || !atFire(to)) return;
          const signal = { ...(m.sdp && { sdp: m.sdp }), ...(m.ice && { ice: m.ice }) };
          return send(to.ws, { t: 'signal', from: p.id, ...(turn ? relayOnly(signal) : signal) });
        }
        case 'admin:login':
          // The same answer whether the key is wrong or admin is off.
          if (!addresses.adminTry(ip)) return tooFast('Too many tries. Wait a minute.');
          if (!keyMatches(m.key, adminKey)) return send(ws, { t: 'error', code: 'denied', message: 'That key is not right' });
          p.admin = true;
          return send(ws, { t: 'reports', reports: mod.list(), all: true });
        case 'owner:login':
          if (!addresses.adminTry(ip)) return tooFast('Too many tries. Wait a minute.');
          if (!keyMatches(m.key, ownerKey)) return send(ws, { t: 'error', code: 'denied', message: 'That key is not right' });
          grand = true;
          return crown(p);
        case 'owner:pass':
          // Only wrong ones count as tries, so coming back often is no trouble.
          if (passHolds(m.pass, ownerKey, p.key, realNow())) return p.owner ? undefined : crown(p);
          if (!addresses.adminTry(ip)) return tooFast('Too many tries. Wait a minute.');
          return send(ws, { t: 'owner', on: false, look: false, message: 'Log in as the owner again on this device' });
        case 'owner:out':
          return resign(p);
        case 'owner:look':
          if (!p.owner) return send(ws, { t: 'error', code: 'denied', message: 'Only the Guardian can do that' });
          grand = m.on;
          show(p, m.on);
          return send(ws, { t: 'owner', on: true, look: m.on });
        case 'admin':
          return moderate(p, m);
        case 'clock': {
          if (!devClock) return;
          const real = realNow();
          warp = m.minute === undefined && !m.speed ? undefined : { from: m.minute === undefined ? real : istStart(istDay(real)) + m.minute * 60_000, at: real, speed: m.speed ?? 1 };
          return tellTime();
        }
        case 'rush:start': {
          if (p.woods || mustShow()) return; // campus only
          const now = performance.now();
          if (room.rush.start(now)) room.broadcast({ t: 'rush', rush: room.rush.state(now) });
        }
      }
    });

    ws.on('close', () => { if (player) drop(player); });
  });

  let coinDay = istDay(realNow());
  let nextBoard = 0, boardWeek = istWeek(Date.now());
  const loop = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) if (room.players.size || room.rush.phase !== 'idle' || room.race.phase !== 'idle') room.tick(now);
    onTick?.(performance.now() - now);
    if (istDay(realNow()) !== coinDay) { coinDay = istDay(realNow()); for (const p of everyone()) p.room.tellPurse(p); } // midnight brings new coins
    // Rankings go out in batches, and once more when a new league week begins.
    const week = istWeek(Date.now());
    if (now < nextBoard || (!profiles.boardDirty && week === boardWeek)) return;
    nextBoard = now + BOARD_EVERY;
    boardWeek = week;
    profiles.boardDirty = false;
    const board = profiles.board(Date.now());
    for (const room of rooms.values()) room.broadcast({ t: 'board', board });
  }, 1000 / TICK_HZ);
  const heartbeat = setInterval(() => {
    tellTime(); // a device's timer drifts, and stops while it sleeps
    for (const ws of wss.clients) {
      if (!alive.has(ws)) ws.terminate();
      else {
        alive.delete(ws);
        ws.ping();
      }
    }
    addresses.sweep();
  }, HEARTBEAT_MS);

  return new Promise<{ port: number; rooms: ReadonlyMap<string, Room>; close: () => void }>((resolve, reject) => {
    http.on('error', reject);
    wss.on('error', reject);
    http.listen(port, () => resolve({
      port: (http.address() as AddressInfo).port,
      rooms, // for tests, which cannot wait for a peak
      close: () => {
        clearInterval(loop);
        clearInterval(heartbeat);
        profiles.flush();
        for (const ws of wss.clients) ws.terminate();
        wss.close();
        http.close();
      },
    }));
  });
}

if (import.meta.main) {
  const { port, close } = await startServer({
    port: Number(process.env.PORT) || 8787,
    webDir: fileURLToPath(new URL('../../web/dist', import.meta.url)),
    // Render sets the second one by itself.
    siteUrl: process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL,
    noticesFile: process.env.NOTICES_FILE || fileURLToPath(new URL('../data/notices.json', import.meta.url)),
    bansFile: process.env.BANS_FILE || fileURLToPath(new URL('../data/bans.json', import.meta.url)),
    reportsFile: process.env.REPORTS_FILE || fileURLToPath(new URL('../data/reports.json', import.meta.url)),
    adminKey: process.env.ADMIN_KEY,
    ownerKey: process.env.OWNER_KEY,
    guardianFile: process.env.GUARDIAN_FILE || fileURLToPath(new URL('../data/guardian.json', import.meta.url)),
    turn: process.env.TURN_URLS && process.env.TURN_SECRET ? { urls: process.env.TURN_URLS.split(',').map((u) => u.trim()), secret: process.env.TURN_SECRET } : undefined,
    directVoice: process.argv.includes('--dev'), // only `pnpm dev` passes it
    devClock: process.argv.includes('--dev') && process.env.NODE_ENV !== 'production' && !process.env.RENDER,
    // Render puts Cloudflare in front of every service, and Cloudflare always writes this one itself. X-Forwarded-For keeps whatever the visitor sent.
    addressHeader: process.env.RENDER ? 'cf-connecting-ip' : undefined,
    profilesFile: process.env.PROFILES_FILE || fileURLToPath(new URL('../data/profiles.json', import.meta.url)),
  });
  // Hosts send SIGTERM before a restart; save what the last few seconds earned.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { close(); process.exit(0); });
  console.log(`Campus server on http://localhost:${port} (game socket at /ws)`);
}
