import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import {
  ClientMessage, FUTSAL_RANGE, MATCH_MIN_MS, MAX_Y, PITCH, SCOOTER, SPRINT_SPEED, START, TICK_HZ, TO_CAMPUS, TO_WOODS, TRAVEL, WOODS_SPRINT, ZONES,
  atCrossing, atStart, canMount, canWear, gridSpot, inWoods, isBlocked, istDay, istWeek, onPitch, onRoad, woodsHeight,
  type Counts, type Feat, type Notice, type PlayerInfo, type ServerMessage, type SnapRow,
} from '@iter/shared';
import { WebSocketServer, type WebSocket } from 'ws';
import { FearDirector, type Guest } from './fear.ts';
import { FutsalMatch } from './futsal.ts';
import { LightTheWay } from './lightTheWay.ts';
import { loadNotices, saveNotices } from './notices.ts';
import { Profiles, hashToken } from './profiles.ts';
import { GroupRace } from './race.ts';
import { RUSH_TIMINGS, RelicRush } from './relicRush.ts';
import { serveFolder } from './static.ts';
import { Trials } from './trial.ts';
import { Wildlife } from './wildlife.ts';

const MAX_PLAYERS = 60;
/** The one permanent room; only its notices are saved to disk. */
const MAIN_ROOM = 'campus';
const MAX_NOTICES = 30;
const HEARTBEAT_MS = 15_000;
const BOARD_EVERY = 5_000;
/** Someone whose connection drops in the woods comes back to the same spot if they return this soon. */
const WOODS_MEMORY_MS = 120_000;
/** Animals and the Watcher are sent this often. */
const WILD_EVERY = 200;

/** Token bucket: `burst` actions at once, refilled over `perMs`. */
class Limiter {
  private tokens: number;
  private last = performance.now();
  private burst: number;
  private perMs: number;
  constructor(burst: number, perMs: number) {
    this.tokens = this.burst = burst;
    this.perMs = perMs;
  }
  take(cost = 1): boolean {
    const now = performance.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) * this.burst) / this.perMs);
    this.last = now;
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}

interface Player extends PlayerInfo {
  ws: WebSocket;
  room: Room;
  seq: number;
  limits: { chat: Limiter; notice: Limiter; emote: Limiter; teleport: Limiter; travel: Limiter; action: Limiter; kick: Limiter };
  /** Close enough to the pitch to be sent the match. */
  nearPitch: boolean;
  /** In the match, as of the last tick. */
  playing: boolean;
  /** Which way their camera points, in the woods. */
  gaze: number;
  /** No scares. Until they choose, everyone is calm. */
  calm: boolean;
  /** Metres a second over the last tick, and where that was. */
  speed: number; wasAt: [number, number];
  /** When they came into the woods, and how often they lit all five lanterns. */
  cameAt: number; lights: number;
  /** Hashed identity. Private: publicInfo must never copy it. */
  key: string | undefined;
}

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
  light = new LightTheWay();
  private wildAt = 0;
  counts: Counts = { futsal: 0, 'race-start': 0 };
  name: string;
  /** Where people were when their connection dropped in the woods, by hashed identity. */
  lostInWoods = new Map<string, { x: number; y: number; z: number; yaw: number; until: number }>();
  /** Only the main room has these, so nothing done elsewhere earns or saves progress. */
  private profiles: Profiles | undefined;
  constructor(name: string, timings: typeof RUSH_TIMINGS, profiles?: Profiles) {
    this.name = name;
    this.profiles = profiles;
    this.trials.record = profiles?.record ?? null;
    this.rush = new RelicRush(timings);
  }
  broadcast(msg: ServerMessage, to: (p: Player) => boolean = () => true) {
    const data = JSON.stringify(msg);
    for (const p of this.players.values()) if (to(p) && p.ws.readyState === p.ws.OPEN) p.ws.send(data);
  }
  tick(now: number) {
    if (this.rush.tick(now)) this.broadcast({ t: 'rush', rush: this.rush.state(now) });
    for (const p of this.players.values())
      for (const { taken, relic } of this.rush.collect(p)) {
        this.broadcast({ t: 'rush:pickup', relicId: taken.id, playerId: p.id, relic, scores: this.rush.ranking() });
        this.award(p, 'relic');
      }
    this.tickFutsal(now);
    this.tickRace(now);
    this.tickWoods(now);
    const futsal = this.futsal.humans.length, race = new Set([...this.race.ids, ...this.trials.riding]).size;
    if (futsal !== this.counts.futsal || race !== this.counts['race-start']) this.broadcast({ t: 'counts', counts: (this.counts = { futsal, 'race-start': race }) });
    // Campus and woods each hear only about their own.
    for (const woods of [false, true]) {
      const rows = [...this.players.values()].filter((p) => p.woods === woods).map((p): SnapRow => [p.id, round(p.x), round(p.y), round(p.z), round(p.yaw), p.anim, p.riding ? 1 : 0]);
      if (rows.length) this.broadcast({ t: 'snap', time: Math.round(now), rows }, (p) => p.woods === woods);
    }
  }
  /** The only way to earn XP: the server saw it happen. */
  award(p: Player, feat: Feat, lapMs?: number) {
    if (!this.profiles || !p.key) return;
    const now = Date.now(), { level, levelUp } = this.profiles.award(p.key, p, feat, now, lapMs);
    send(p.ws, { t: 'progress', progress: this.profiles.progress(p.key, now) });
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
    const { changed, lit, timers, won } = this.light.tick(now, dt, people);
    if (!people.length) return void this.fear.tick(now, dt, []);
    for (const { id, ms } of timers) send(this.players.get(id)!.ws, { t: 'lighting', ms });
    if (lit.length) this.fear.lit();
    if (won) this.won(people, won, now);
    if (changed) this.broadcast({ t: 'light', light: this.light.state(now) }, (p) => p.woods);
    this.wildlife.tick(now, dt, people);
    this.fear.herdNear = ({ x, z, gaze }) => this.wildlife.animals.some((a) => (a.kind === 'stag' || a.kind === 'doe') && Math.hypot(a.x - x, a.z - z) < 24 && Math.cos(Math.atan2(a.x - x, a.z - z) - gaze) > 0.6);
    for (const o of this.fear.tick(now, dt, people.map((p): Guest => ({ id: p.id, x: p.x, z: p.z, gaze: p.gaze, lantern: p.lantern, calm: p.calm })))) {
      if (o.e === 'woken') {
        const p = this.players.get(o.id)!;
        send(p.ws, { t: 'woken' });
        place(p, TO_CAMPUS.x, 0, TO_CAMPUS.z, TO_CAMPUS.yaw);
        continue;
      }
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
    const rows = this.wildlife.rows(), w = this.fear.watcher, watcher: [number, number, number] | null = w && [round(w.x), round(w.z), round(w.yaw)];
    for (const calm of [false, true]) this.broadcast({ t: 'wild', rows, watcher: calm ? null : watcher }, (p) => p.woods && p.calm === calm);
  }
  /** Everyone who has been there for a minute shares in it. */
  private won(people: Player[], { ms, group }: { ms: number; group: boolean }, now: number) {
    for (const p of people) {
      if (now - p.cameAt < Math.min(60_000, ms)) continue;
      p.survivor = istDay(Date.now());
      this.broadcast({ t: 'survivor', id: p.id, day: p.survivor });
      if (!this.profiles || !p.key) continue;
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
    if (p.key) this.profiles?.wear(p.key, look);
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
    const ev = this.trials.move(p, now);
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

const round = (n: number) => Math.round(n * 100) / 100;
const send = (ws: WebSocket, msg: ServerMessage) => ws.send(JSON.stringify(msg));
const publicInfo = ({ id, name, badge, hostel, color, hair, skin, x, y, z, yaw, anim, riding, level, look, woods, lantern, survivor }: Player, to: Player): PlayerInfo => ({ id, name, badge, hostel, color, hair, skin, ...(woods === to.woods ? { x, y, z } : { x: 0, y: 0, z: 0 }), yaw, anim, riding, level, look, ...(survivor && { survivor }), woods, lantern });

/** Speed and wall check. The radius is smaller than the client's so rounded corners are not rejected. */
function legalMove(p: Player, x: number, y: number, z: number): boolean {
  const woods = inWoods(p.x), floor = woods ? woodsHeight(x, z) : 0;
  if (y < floor - (woods ? 0.6 : 0) || y > floor + MAX_Y) return false;
  const dist = Math.hypot(x - p.x, z - p.z);
  const road = onRoad(x, z, 1.2) || onRoad(p.x, p.z, 1.2);
  if (!p.limits.travel.take(dist / (woods ? WOODS_SPRINT : !p.riding ? SPRINT_SPEED : road ? SCOOTER.road : SCOOTER.grass))) return false;
  if (p.riding && onPitch(x, z)) return false;
  const steps = Math.max(1, Math.ceil(dist / 0.3));
  for (let i = 1; i <= steps; i++)
    if (isBlocked(p.x + ((x - p.x) * i) / steps, p.z + ((z - p.z) * i) / steps, Math.max(y, p.y), 0.15)) return false;
  return true;
}

function place(p: Player, x: number, y: number, z: number, yaw: number) {
  const woods = inWoods(x), crossed = woods !== p.woods;
  Object.assign(p, { x, y, z, yaw, woods, seq: p.seq + 1, wasAt: [x, z] });
  if (crossed && woods) Object.assign(p, { cameAt: performance.now(), gaze: yaw });
  // Said before the move itself, so nobody is drawn in the wrong place.
  if (crossed) p.room.broadcast({ t: 'place', id: p.id, woods });
  send(p.ws, { t: 'correct', seq: p.seq, x, y, z, yaw });
  if (crossed && woods) p.room.welcomeToWoods(p);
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
  timings?: typeof RUSH_TIMINGS;
  /** Built web app to serve next to the game, so one address is enough. */
  webDir?: string;
  /** Public address of the site, such as https://example.org. */
  siteUrl?: string;
  /** Where the main room's noticeboard is kept between restarts. */
  noticesFile?: string;
  /** Where the main room's player progress is kept. */
  profilesFile?: string;
  /** Told how long each tick took, in ms. Used by test/load.ts. */
  onTick?: (ms: number) => void;
}

export function startServer({ port = 8787, timings = RUSH_TIMINGS, webDir, siteUrl, noticesFile, profilesFile, onTick }: Options = {}) {
  const rooms = new Map<string, Room>();
  const saved = noticesFile ? loadNotices(noticesFile).slice(0, MAX_NOTICES) : [];
  let nextId = Math.max(0, ...saved.map((n) => n.id)) + 1;
  const profiles = new Profiles(profilesFile);
  const main = new Room(MAIN_ROOM, timings, profiles);
  if (saved.length) main.notices = saved;
  rooms.set(MAIN_ROOM, main);
  /** Takes a player out of their room. Safe to call twice. */
  const drop = ({ room, id, key, woods, x, y, z, yaw }: Player) => {
    if (!room.players.delete(id)) return;
    const now = Date.now();
    for (const [k, { until }] of room.lostInWoods) if (until < now) room.lostInWoods.delete(k);
    if (woods && key) room.lostInWoods.set(key, { x, y, z, yaw, until: now + WOODS_MEMORY_MS });
    room.futsal.leave(id);
    room.trials.cancel(id);
    room.race.quit(id);
    room.broadcast({ t: 'left', id });
    // The default room keeps its notices while the server runs.
    if (!room.players.size && room.name !== MAIN_ROOM) rooms.delete(room.name);
  };
  const http = createServer(serveFolder(webDir, siteUrl && new URL(siteUrl).origin));
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 });
  const alive = new WeakSet<WebSocket>();

  wss.on('connection', (ws) => {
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
        let room = rooms.get(m.room);
        if (!room) rooms.set(m.room, (room = new Room(m.room, timings)));
        const key = m.token && hashToken(m.token), now = Date.now();
        // Same person twice: the newest connection wins.
        for (const old of room.players.values()) if (key && old.key === key) {
          send(old.ws, { t: 'error', code: 'replaced', message: 'You joined from another tab or device' });
          drop(old);
          old.ws.close();
        }
        rooms.set(room.name, room); // in case that emptied it
        if (room.players.size >= MAX_PLAYERS) return send(ws, { t: 'error', code: 'full', message: 'This room is full' });
        const known = key ? profiles.join(key, m, now) : { level: 1, look: {}, hostel: m.hostel, lights: 0, survivor: undefined };
        const gate = ZONES.find((z) => z.id === 'main-gate')!, back = key ? room.lostInWoods.get(key) : undefined;
        if (key) room.lostInWoods.delete(key);
        const spot = back && back.until > now ? back : { x: gate.x + (Math.random() - 0.5) * 3, y: 0, z: gate.z + (Math.random() - 0.5) * 3, yaw: 0 };
        player = {
          id: nextId++, name: m.name, badge: m.badge, hostel: known.hostel, color: m.color, hair: m.hair, skin: m.skin, level: known.level, look: known.look, key, ws, room, seq: 0,
          x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, woods: inWoods(spot.x), lantern: true, anim: 0, riding: false, survivor: known.survivor, lights: known.lights, gaze: spot.yaw, calm: true, speed: 0, wasAt: [spot.x, spot.z], cameAt: performance.now(), nearPitch: false, playing: false,
          limits: {
            chat: new Limiter(5, 10_000), notice: new Limiter(1, 15_000), emote: new Limiter(4, 2_000), teleport: new Limiter(5, 5_000),
            action: new Limiter(6, 3_000), kick: new Limiter(6, 1_000),
            // Seconds of movement at top speed: 20% over real time, with a second of slack for network bursts.
            travel: new Limiter(1.2, 1000),
          },
        };
        for (const to of room.players.values()) send(to.ws, { t: 'joined', player: publicInfo(player, to) });
        room.players.set(player.id, player);
        send(ws, {
          t: 'welcome', id: player.id, room: room.name, players: [...room.players.values()].map((p) => publicInfo(p, player!)),
          notices: room.notices, rush: room.rush.state(performance.now()),
          race: room.race.state(performance.now()), record: room.trials.record,
          board: profiles.board(now), progress: key ? profiles.progress(key, now) : null, counts: room.counts,
        });
        if (player.woods) room.welcomeToWoods(player);
        if (known.hostel !== m.hostel) send(ws, { t: 'error', code: 'locked', message: `You have points for ${known.hostel} this week, so you stay there until Monday` });
        return;
      }

      const p = player, room = p.room;
      const tooFast = (message: string) => send(ws, { t: 'error', code: 'rate', message });
      switch (m.t) {
        case 'move':
          if (m.seq !== p.seq) return;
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
        case 'calm':
          if (p.limits.action.take()) p.calm = m.on;
          return;
        case 'emote':
          if (p.limits.emote.take()) room.broadcast({ t: 'emote', id: p.id, emote: m.id });
          return;
        case 'chat':
          if (!p.limits.chat.take()) return tooFast('Slow down a little before the next message');
          return room.broadcast({ t: 'chat', id: p.id, name: p.name, text: m.text });
        case 'teleport': {
          const zone = TRAVEL.find((z) => z.id === m.zoneId);
          if (!zone || !p.limits.teleport.take()) return;
          // Spread arrivals out so a group does not land in one stack.
          const x = zone.x + (Math.random() - 0.5) * 3, z = zone.z + (Math.random() - 0.5) * 3;
          const free = !isBlocked(x, z, 0);
          room.futsal.leave(p.id);
          room.ride(p, false);
          place(p, free ? x : zone.x, 0, free ? z : zone.z, zone.yaw + Math.PI);
          return;
        }
        case 'notice':
          if (!p.limits.notice.take()) return tooFast('You can post one notice every 15 seconds');
          room.notices = [{ id: nextId++, author: p.name, badge: p.badge, text: m.text, at: Date.now() }, ...room.notices].slice(0, MAX_NOTICES);
          if (noticesFile && room.name === MAIN_ROOM) saveNotices(noticesFile, room.notices);
          return room.broadcast({ t: 'notices', notices: room.notices });
        case 'futsal:join':
          if (!p.limits.action.take()) return;
          room.ride(p, false);
          if (!room.futsal.join(p, performance.now())) tooFast('Both teams are full right now');
          return;
        case 'kick':
          if (p.limits.kick.take()) room.futsal.kick(p.id, m.power, performance.now());
          return;
        case 'ride':
          if (p.limits.action.take() && (!m.on || canMount(p.x, p.z))) room.ride(p, m.on);
          return;
        case 'look':
          if (!p.limits.action.take()) return tooFast('Slow down a little');
          if (!canWear(m.look, p.level, p.lights)) return send(ws, { t: 'error', code: 'invalid', message: 'You have not unlocked that yet' });
          return room.wear(p, m.look);
        case 'race':
          if (!p.limits.action.take() || !atStart(p.x, p.z)) return;
          if (room.race.enter(p, performance.now())) room.ride(p, true);
          return;
        case 'rush:start': {
          if (p.woods) return; // campus only
          const now = performance.now();
          if (room.rush.start(now)) room.broadcast({ t: 'rush', rush: room.rush.state(now) });
        }
      }
    });

    ws.on('close', () => { if (player) drop(player); });
  });

  let nextBoard = 0, boardWeek = istWeek(Date.now());
  const loop = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) if (room.players.size || room.rush.phase !== 'idle' || room.race.phase !== 'idle') room.tick(now);
    onTick?.(performance.now() - now);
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
    for (const ws of wss.clients) {
      if (!alive.has(ws)) ws.terminate();
      else {
        alive.delete(ws);
        ws.ping();
      }
    }
  }, HEARTBEAT_MS);

  return new Promise<{ port: number; close: () => void }>((resolve, reject) => {
    http.on('error', reject);
    wss.on('error', reject);
    http.listen(port, () => resolve({
      port: (http.address() as AddressInfo).port,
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
    profilesFile: process.env.PROFILES_FILE || fileURLToPath(new URL('../data/profiles.json', import.meta.url)),
  });
  // Hosts send SIGTERM before a restart; save what the last few seconds earned.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => { close(); process.exit(0); });
  console.log(`Campus server on http://localhost:${port} (game socket at /ws)`);
}
