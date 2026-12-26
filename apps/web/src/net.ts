import { ANIM, type BusNo, type CampDeed, type CampState, type CampThing, COURSE, PARTY_MOVES, REACTIONS, SEATS, atCamp, GOODBYE, cosmetic, inWoods, KICK_REACH, TEAMS, type ClientMessage, type EmoteId, type Goods, type ItemId, type PlayerInfo, type Pass, type Profile, type ServerMessage, type SnapRow } from '@iter/shared';
import type { Vector3 } from 'three';
import { sfx } from './audio.ts';
import { horn } from './bus/sound.ts';
import { heardSeats } from './bus/ride.ts';
import { heardBus, seatPlace } from './bus/state.ts';
import { heardClock, wantedClock } from './clock.ts';
import { clap, clink, strum } from './camp/sound.ts';
import { heardFee, heardLines } from './fees/state.ts';
import { heardBite, heardCounter, heardGoods, heardIce } from './shops/state.ts';
import { heardGate } from './gate/state.ts';
import { heardGuardian } from './guardian/state.ts';
import { keepOwnerPass, myToken, ownerPass } from './identity.ts';
import { current, lapGap, lapTime, saveBest } from './laps.ts';
import { heardSignal, heardVoice, leaveVoice, voiceList, voiceRefused } from './voice.ts';
import { banner, get, saveCourage, set, toast } from './store.ts';
import { play, ground } from './woods/sound.ts';
import { beasts, heardHush, heardScare, heardWild, still } from './woods/wild.ts';

/** What an avatar needs each frame. Mutated in place, never put in React state. */
export interface Body { x: number; y: number; z: number; yaw: number; anim: number; /** 4 is the spin, which only goal celebrations use. */
  emote: EmoteId | 4 | 0; emoteUntil: number; kickAt: number; levelAt: number; /** The Guardian's staff came down, and a hand was given. */ strikeAt?: number; helpAt?: number; /** Their circle of light burns until then. */ glowUntil?: number; /** Where the lantern on their staff is, while it is in their hand. */ staff?: Vector3 | undefined; /** Caught and held on the ground until then. */ pinnedUntil?: number; riding: boolean; /** Whether their lantern is lit. Everyone carries one in the woods. */ lantern: boolean;
  /** Where the right hand was last drawn, for the lantern. */ hand?: Vector3; /** Carried at the camp, in place of the lantern. */ held?: CampThing | undefined; /** How far a marshmallow has cooked. */ item?: { cook: number; over: boolean } | undefined;
  /** From one of the shops, in the right hand or both arms. */ goods?: Goods | undefined; /** The last piece they ate. */ bite?: { at: number; item: ItemId };
  /** Their seat in a college bus. */ bus?: { bus: BusNo; seat: number } | undefined; /** Which of SEATS they sit on. */ seat?: number | undefined; /** The last thing they did at the camp. */ deed?: { what: CampDeed; n: number; at: number }; /** Which way the head has turned, from straight ahead. */ gaze?: number; /** While they say something. */ talk?: { from: number; to: number }; /** An ID card in their hand: for a guard, or for friends. */ card?: { from: number; to: number; pass: Pass; check: boolean } }
interface Snap { t: number; x: number; y: number; z: number; yaw: number; anim: number; riding: boolean }
export interface Remote extends Body { snaps: Snap[] }

export const me: Body & { speed: number; vy: number; seq: number; camYaw: number; camPitch: number; /** Let in at the Main Gate today. */ cleared: boolean; /** The server walks me out of a bus's way until then. */ ledUntil: number } = { cleared: false, ledUntil: 0, x: 0, y: 0, z: 0, yaw: 0, anim: 0, emote: 0, emoteUntil: 0, kickAt: 0, levelAt: -Infinity, riding: false, lantern: true, speed: 0, vy: 0, seq: 0, camYaw: Math.PI, camPitch: 0.16 };
/** Everyone else, plus the futsal bots under their negative ids. */
export const remotes = new Map<number, Remote>();
const remote = (x: number, y: number, z: number, yaw = 0, anim = 0, riding = false): Remote => ({ x, y, z, yaw, anim, emote: 0, emoteUntil: 0, kickAt: 0, levelAt: -Infinity, riding, lantern: true, snaps: [] });
export const ball = remote(0, 0, 0);

/** Long enough to read: 4 seconds, and more for more words. */
export const bubbleMs = (text: string) => 4000 + text.length * 55;

/** Words over someone's head for a while. */
export function bubble(id: number, text: string) {
  const key = ++lineKey;
  set({ bubbles: { ...get().bubbles, [id]: { text, key } } });
  setTimeout(() => {
    const { [id]: shown, ...rest } = get().bubbles;
    if (shown?.key === key) set({ bubbles: rest });
  }, bubbleMs(text));
  return key;
}

const INTERP_DELAY = 110;
const EMOTE_MS = 3200, PARTY_MS = 15_000;
let ws: WebSocket | undefined;
let retry = 0;
let clockOffset = Infinity;
let lineKey = 0;
/** Kept in memory only, to stay an admin when the connection drops. */
let adminKey = '';
/** Logs the owner in again after a dropped connection, and next time too if this device is remembered. */
let pass = ownerPass(), remember = false;
let wanted = import.meta.env.DEV ? wantedClock(location.search) : undefined;

export function send(m: ClientMessage) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

export function adminLogin(key: string) {
  adminKey = key;
  send({ t: 'admin:login', key });
}

export function ownerLogin(key: string, keep: boolean) {
  remember = keep;
  send({ t: 'owner:login', key });
}
export function forgetDevice() {
  keepOwnerPass((pass = ''));
  send({ t: 'owner:out' });
}
function heardOwner(m: Extract<ServerMessage, { t: 'owner' }>) {
  const was = get().owner;
  if (m.pass) { pass = m.pass; if (remember) keepOwnerPass(pass); }
  if (!m.on) {
    pass = ''; // so that two devices do not keep taking it from each other
    if (!was) keepOwnerPass(''); // refused: too old, or the key has changed
    if (!adminKey) set({ reports: null });
    set({ powers: null, danger: [] });
  }
  set({ owner: m.on ? { look: m.look } : null, ...(!m.look && { danger: [] }) });
  if (m.message) toast(m.message, 6000);
}

export function connect(profile: Profile) {
  set({ profile, status: 'connecting' });
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws = socket;
  const asked = new URLSearchParams(location.search).get('room') ?? '';
  const room = /^[a-z0-9-]{1,24}$/.test(asked) ? asked : 'campus';
  socket.onopen = () => send({ t: 'join', ...profile, room, token: myToken() });
  socket.onmessage = (e) => handle(JSON.parse(e.data as string) as ServerMessage);
  socket.onclose = () => {
    leaveVoice();
    remotes.clear();
    set({ status: 'connecting', players: [], bubbles: {} });
    setTimeout(() => connect(profile), Math.min(8000, 500 * 2 ** retry++));
  };
}

function teleport(p: { x: number; y: number; z: number; yaw: number }) {
  const far = Math.hypot(p.x - me.x, p.z - me.z) > 6;
  Object.assign(me, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vy: 0, speed: 0 });
  if (far) me.camYaw = p.yaw + Math.PI;
  const woods = inWoods(p.x);
  if (woods === get().woods) return;
  set({ woods, lighting: null });
  beasts.clear();
  for (const [id, r] of remotes) if (id > 0) unseen(r);
}
/** Out of sight until the server says where they are: they, or we, have just changed place. */
const unseen = (r: Remote) => { Object.assign(r, { y: -99, snaps: [] }); };
function addRemote(p: PlayerInfo) {
  const r = remote(p.x, p.y, p.z, p.yaw, p.anim, p.riding);
  r.lantern = p.lantern;
  r.goods = p.goods;
  remotes.set(p.id, r);
}
function pushSnap(r: Remote | undefined, t: number, [, x, y, z, yaw, anim, riding]: SnapRow) {
  if (!r) return;
  r.snaps.push({ t, x, y, z, yaw, anim, riding: riding === 1 });
  if (r.snaps.length > 20) r.snaps.shift();
}

/** Turns "time left" into a moment on this machine's clock. */
const timed = <T extends { remainMs: number }>(s: T) => ({ ...s, endsAt: performance.now() + s.remainMs });

function handle(m: ServerMessage) {
  const s = get();
  switch (m.t) {
    case 'welcome': {
      retry = 0;
      heardClock(m.clock);
      if (import.meta.env.DEV && wanted) { send(wanted); wanted = undefined; } // once: a reconnect must not turn the clock back
      clockOffset = Infinity;
      remotes.clear();
      for (const p of m.players) if (p.id === m.id) teleport(p);
        else addRemote(p);
      me.seq = 0;
      me.pinnedUntil = 0;
      me.riding = false;
      me.goods = m.players.find((p) => p.id === m.id)?.goods;
      me.lantern = true;
      me.cleared = !!m.players.find((p) => p.id === m.id)?.pass;
      heardBusy();
      if (adminKey) send({ t: 'admin:login', key: adminKey });
      if (pass) send({ t: 'owner:pass', pass });
      if (s.courage === 'scary') send({ t: 'calm', on: false }); // everyone is calm until they say otherwise
      return set({
        muteList: [], reports: null, owner: null, powers: null, danger: [], invite: null, slip: 'none', fees: { lines: [], busy: [], token: [] },
        riding: false, lap: null, record: m.record, race: timed(m.race), board: m.board, progress: m.progress, counts: m.counts,
         status: 'online', myId: m.id, players: m.players, notices: m.notices, rush: timed(m.rush),
      });
    }
    case 'clock':
      return heardClock(m.clock);
    case 'joined':
      addRemote(m.player);
      return set({ players: [...s.players, m.player] });
    case 'left':
      remotes.delete(m.id);
      return set({ players: s.players.filter((p) => p.id !== m.id) });
    case 'snap': {
      // The smallest delay seen is the best estimate of the clock difference.
      clockOffset = Math.min(clockOffset + 0.05, performance.now() - m.time);
      for (const row of m.rows) pushSnap(remotes.get(row[0]), m.time, row);
      return;
    }
    case 'correct':
      me.seq = m.seq;
      me.ledUntil = !me.riding && Math.hypot(m.x - me.x, m.z - me.z) < 0.5 ? performance.now() + 150 : 0;
      return teleport(m);
    case 'place': {
      const r = remotes.get(m.id);
      if (r) unseen(r);
      return set({ players: s.players.map((p) => (p.id === m.id ? { ...p, woods: m.woods } : p)) });
    }
    case 'wallet':
      return set({ wallet: { coins: m.coins, own: m.own } });
    case 'goods':
      return heardGoods(m);
    case 'bite':
      return heardBite(m);
    case 'counter':
      return heardCounter(m);
    case 'ice':
      return heardIce(m.blocks);
    case 'bus':
      return heardBus(m.rows);
    case 'seats':
      return heardSeats(m.rows);
    case 'horn':
      return horn(m.bus);
    case 'edge':
      still.wokenAt = performance.now(); // the same fade as when the Watcher takes you
      setTimeout(() => toast('End of the ride. You are back at the Main Gate.', 6000), 2600);
      return;
    case 'gate':
      return heardGate(m);
    case 'fees':
      return heardLines(m);
    case 'fee':
      return heardFee(m.e);
    case 'paid':
      return set({ players: s.players.map((p) => (p.id === m.id ? { ...p, fees: true } : p)) });
    case 'lantern': {
      const b = bodyOf(m.id);
      if (b) b.lantern = m.on;
      return;
    }
    case 'wild':
      return heardWild(m.rows, m.watcher, m.hunter);
    case 'hunt':
      return heardHunt(m);
    case 'scare':
      return heardScare(m.kind, m.x, m.z);
    case 'hush':
      return heardHush(m.ms);
    case 'woken':
      still.wokenAt = performance.now();
      setTimeout(() => toast('You wake at the Back Gate. Nothing is lost.', 6000), 2600);
      return;
    case 'light': {
      const was = s.light, lit = m.light.lanterns.filter((l) => l.lit).length;
      set({ light: { ...m.light, heard: performance.now() } });
      if (m.light.done && !was.done && was.lanterns.length) banner('The way is lit', '#ffd98a');
      else if (lit > was.lanterns.filter((l) => l.lit).length && was.lanterns.length) toast(`${lit} of 5 lanterns burn`);
      return;
    }
    case 'lighting':
      return set({ lighting: m.ms ? { from: performance.now(), to: performance.now() + m.ms } : null });
    case 'survivor':
      return set({ players: s.players.map((p) => (p.id === m.id ? { ...p, survivor: m.day } : p)) });
    case 'camp':
      return heardCamp(m.camp);
    case 'voice':
      return heardVoice(m);
    case 'signal':
      return heardSignal(m);
    case 'deed':
      return campDeed(m.id, m.what, m.n);
    case 'emote':
      if (m.id !== s.myId) playEmote(remotes.get(m.id), m.emote);
      return;
    case 'chat': {
      if (m.id !== s.myId) sfx.message();
      set({ chat: [...s.chat, { key: bubble(m.id, m.text), id: m.id, name: m.name, text: m.text, camp: m.camp, guardian: m.guardian }].slice(-60) });
      const b = bodyOf(m.id);
      if (b) b.talk = { from: performance.now(), to: performance.now() + Math.min(5000, 1000 + m.text.length * 45) };
      return;
    }
    case 'notices':
      return set({ notices: m.notices });
    case 'rush':
      if (m.rush.phase === 'countdown' && !s.woods) sfx.countdown();
      if (m.rush.phase === 'running' && !s.woods) sfx.start();
      if (m.rush.phase === 'podium' && !s.woods) sfx.finish();
      return set({ rush: timed(m.rush) });
    case 'rush:pickup':
      if (m.playerId === s.myId) sfx.pickup();
      return set({ rush: { ...s.rush, scores: m.scores, relics: s.rush.relics.map((r) => (r.id === m.relicId ? m.relic : r)) } });
    case 'futsal': {
      const { futsal } = m, was = s.futsal.phase;
      if (futsal.phase !== was && ['countdown', 'golden', 'result'].includes(futsal.phase)) sfx.whistle();
      for (const id of remotes.keys()) if (id < 0 && !futsal.slots.some((b) => b.id === id)) remotes.delete(id);
      for (const { id } of futsal.slots) if (id < 0 && !remotes.has(id)) remotes.set(id, remote(...futsal.ball));
      if (!futsal.slots.length) Object.assign(ball, { x: futsal.ball[0], y: futsal.ball[1], z: futsal.ball[2], snaps: [] });
      return set({ futsal: timed(futsal) });
    }
    case 'futsal:snap':
      pushSnap(ball, m.time, [0, ...m.ball, 0, 0]);
      for (const row of m.bots) pushSnap(remotes.get(row[0]), m.time, row);
      return;
    case 'futsal:goal':
      sfx.goal();
      banner(m.own ? `Own goal! ${TEAMS[m.team].name} score` : `GOAL! ${m.name}`, TEAMS[m.team].color);
      if (!m.own) playEmote(bodyOf(m.id), Number(cosmetic(s.players.find((p) => p.id === m.id)?.look ?? {}, 'celebration')?.value ?? 2) as Body['emote']);
      return;
    case 'futsal:kick':
      if (m.id === s.myId) return; // already shown when the key was released
      swing(remotes.get(m.id));
      if (Math.hypot(ball.x - me.x, ball.z - me.z) < 30) sfx.kick();
      return;
    case 'counts':
      return set({ counts: m.counts });
    case 'board':
      return set({ board: m.board });
    case 'progress': {
      const done = m.progress.today.find((c, i) => c.done >= c.need && (s.progress?.today[i]?.done ?? 0) < c.need);
      if (done) toast(`Challenge done: ${done.text}`);
      return set({ progress: m.progress });
    }
    case 'level': {
      const b = bodyOf(m.id);
      if (b) b.levelAt = performance.now();
      if (m.id === s.myId) {
        sfx.level();
        banner(`Level ${m.level}!`);
      }
      return set({ players: s.players.map((p) => (p.id === m.id ? { ...p, level: m.level } : p)) });
    }
    case 'look':
      return set({ players: s.players.map((p) => (p.id === m.id ? { ...p, look: m.look } : p)) });
    case 'ride':
      Object.assign(me, { riding: m.on, speed: 0 });
      return set({ riding: m.on, lap: m.on ? s.lap : null });
    case 'lap':
      return lapEvent(m);
    case 'record':
      toast(`New course record: ${m.record.name}, ${lapTime(m.record.ms)}`);
      return set({ record: m.record });
    case 'race': {
      const { phase } = m.race;
      if (phase !== s.race.phase && m.race.racers.some((r) => r.id === s.myId)) {
        if (phase === 'countdown') sfx.countdown();
        if (phase === 'running') sfx.start();
        if (phase === 'podium') sfx.finish();
      }
      return set({ race: timed(m.race) });
    }
    case 'muted': {
      const kept = <T,>(o: Record<number, T>) => Object.fromEntries(Object.entries(o).filter(([id]) => !m.ids.includes(Number(id)))) as Record<number, T>;
      return set({ muteList: m.ids, bubbles: kept(s.bubbles), reactions: kept(s.reactions) });
    }
    case 'info':
      return toast(m.message);
    case 'guardian':
      return set({ players: s.players.map((p) => {
        if (p.id !== m.id) return p;
        const { guardian: _, ...rest } = p;
        return m.on ? { ...rest, guardian: true } : rest;
      }) });
    case 'owner':
      return heardOwner(m);
    case 'powers': case 'danger': case 'strike': case 'glow': case 'pinned': case 'saved': case 'announce': case 'invite': case 'fireworks':
      return heardGuardian(m);
    case 'reports':
      return set(m.all ? { reports: m.reports, toast: '' } : { reports: [...m.reports, ...(s.reports ?? [])] });
    case 'error':
      if (m.code === 'denied') adminKey = '';
      if (m.code === 'voice') voiceRefused();
      // Turned away while joining: closing the socket makes it try again, more slowly each time.
      if (m.code === 'rate' && s.status !== 'online') ws!.close();
      if (GOODBYE.some((c) => c === m.code)) {
        leaveVoice();
        ws!.onclose = null;
        ws!.close();
        set({ status: 'offline', profile: null, modal: 'none' });
      }
      return toast(m.message, GOODBYE.some((c) => c === m.code) ? 10_000 : undefined);
  }
}

function lapEvent(m: Extract<ServerMessage, { t: 'lap' }>) {
  const { best, lap } = get();
  if (m.event === 'start') {
    Object.assign(current, { splits: [], ghost: [] });
    return set({ lap: { startedAt: performance.now(), next: 0, gap: null } });
  }
  if (m.event === 'void') {
    if (m.message) toast(m.message);
    return set({ lap: null });
  }
  current.splits.push(m.ms);
  if (m.event === 'gate') {
    sfx.gate();
    const was = best?.splits[m.next - 1];
    // Trust the server's clock over ours, so the timer never drifts from the result.
    return set({ lap: lap && { startedAt: performance.now() - m.ms, next: m.next, gap: was === undefined ? null : m.ms - was } });
  }
  sfx.finish();
  banner(`${lapTime(m.ms)}${best ? `  ${lapGap(m.ms - best.ms)}` : ''}`);
  if (best && best.ms <= m.ms) return set({ lap: null });
  const mine = { ms: m.ms, splits: current.splits.slice(0, COURSE.length), ghost: current.ghost };
  saveBest(mine);
  set({ lap: null, best: mine });
}

const HINTED = 'iter-hunted';
function heardHunt(m: Extract<ServerMessage, { t: 'hunt' }>) {
  if (m.e === 'howl') play('howl', ground(m.x, m.z, 3));
  if (m.e === 'survived') toast('You got away.', 4000);
  if (m.e !== 'chase' || m.by !== 'werewolf') return;
  try { if (localStorage.getItem(HINTED)) return; localStorage.setItem(HINTED, '1'); } catch { /* then it is said every time */ }
  toast('Get to the fire, or use a torch', 8000);
}
function heardCamp(camp: CampState) {
  const held = new Map(camp.held.map((h) => [h.id, h])), { myId } = get(), sat = me.seat, brand = me.held === 'brand';
  for (const [id, b] of [[myId, me] as const, ...remotes]) {
    const h = held.get(id), seat = camp.seats.indexOf(id);
    b.held = h?.thing;
    b.item = h?.thing === 'stick' ? { cook: h.cook, over: h.over } : undefined;
    b.seat = id > 0 && seat >= 0 ? seat : undefined;
  }
  if (brand && me.held !== 'brand') toast('Your torch is out');
  // Sitting down: look over your own shoulder at the circle.
  if (me.seat !== undefined && sat === undefined) Object.assign(me, { camYaw: SEATS[me.seat]!.yaw + Math.PI + 0.5, camPitch: 0.3, emote: 0 });
  set({ camp: { ...camp, heard: performance.now() } });
  voiceList(camp.voice);
}
export const doCamp = (act: Extract<ClientMessage, { t: 'camp' }>['act'], n = 0) => send({ t: 'camp', act, n });

let reactionKey = 0;
function campDeed(id: number, what: CampDeed, n: number) {
  const b = bodyOf(id), s = get();
  if (!b) return;
  if (what !== 'clink') b.deed = { what, n, at: performance.now() };
  if (what === 'clink') clink(b);
  if (what === 'strum' && b !== me) strum(b, n); // your own is heard at once
  if (what === 'out' && b === me) toast(['Still raw. Hold it a little longer.', 'Golden! Perfect.', 'Burnt. Crunchy, at least.'][n]!);
  if (what !== 'react') return;
  if (REACTIONS[n]?.name === 'Clap') clap(b);
  const key = ++reactionKey;
  set({ reactions: { ...s.reactions, [id]: { n, key } } });
  setTimeout(() => {
    const { [id]: shown, ...rest } = get().reactions;
    if (shown?.key === key) set({ reactions: rest });
  }, 2600);
}
/** Picks a chord and plays it. */
export function playChord(n: number) {
  set({ chord: n });
  me.deed = { what: 'strum', n, at: performance.now() };
  strum(me, n);
  doCamp('strum', n);
}

export const bodyOf = (id: number): Body | undefined => (id === get().myId ? me : remotes.get(id));
function playEmote(b: Body | undefined, id: Body['emote']) {
  if (b) Object.assign(b, { emote: id, emoteUntil: performance.now() + (id > 4 ? PARTY_MS : EMOTE_MS) });
}
let moves = 0;
export function emote(id: EmoteId) {
  if (id === 3 && get().camp.party && atCamp(me)) id = PARTY_MOVES[moves++ % 3]!; // Dance goes through the three party moves
  playEmote(me, id);
  send({ t: 'emote', id });
}

let busy = false;
/** In a menu, typing or looking at another tab: the server lets nothing hunt you. */
export function tellBusy(on: boolean) { if (on !== busy) send({ t: 'busy', on: (busy = on) }); }
/** A new connection starts as not busy. */
const heardBusy = () => { busy = false; };
/** Scares on or off, from the gate or from Settings. */
export function choose(courage: 'scary' | 'calm') {
  saveCourage(courage);
  send({ t: 'calm', on: courage === 'calm' });
}
/** Shown at once; the server tells the others. */
export function toggleLantern() {
  me.lantern = !me.lantern;
  send({ t: 'lantern', on: me.lantern });
}

function swing(b: Body | undefined) {
  if (b) b.kickAt = performance.now();
}
/** The leg and the thump come at once; the ball moves when the server says so. */
export function kick(power: number) {
  swing(me);
  if (Math.hypot(ball.x - me.x, ball.z - me.z) < KICK_REACH + 0.3) sfx.kick();
  sendMove(); // the server aims along the newest facing it knows
  send({ t: 'kick', power });
}
export const sendMove = () => send({ t: 'move', seq: me.seq, x: me.x, y: Math.max(0, me.y), z: me.z, yaw: me.yaw, anim: me.anim });

/** Moves every remote body to where it was INTERP_DELAY ago, between two real snapshots. */
export function interpolateRemotes() {
  const t = performance.now() - clockOffset - INTERP_DELAY;
  for (const r of [ball, ...remotes.values()]) {
    if (r.bus) { Object.assign(r, seatPlace(r.bus), { anim: ANIM.idle, riding: false, snaps: r.snaps.slice(-1) }); continue; }
    while (r.snaps.length > 2 && r.snaps[1]!.t <= t) r.snaps.shift();
    const [a, b] = r.snaps;
    if (!a) continue;
    const to = b ?? a;
    const k = to.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (to.t - a.t))) : 1;
    // A big jump is a fast-travel: cut instead of sliding across campus.
    const f = Math.hypot(to.x - a.x, to.z - a.z) > 5 ? Math.round(k) : k;
    r.x = a.x + (to.x - a.x) * f;
    r.y = a.y + (to.y - a.y) * f;
    r.z = a.z + (to.z - a.z) * f;
    r.yaw = a.yaw + angleDelta(a.yaw, to.yaw) * f;
    r.anim = to.anim;
    r.riding = to.riding;
    if (r.anim === ANIM.walk || r.anim === ANIM.run) r.emote = 0;
  }
}
/** Shortest signed turn from a to b. */
export const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
