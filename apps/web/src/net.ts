import { ANIM, type CampState, type CampThing, COURSE, GOODBYE, cosmetic, inWoods, KICK_REACH, TEAMS, type ClientMessage, type EmoteId, type PlayerInfo, type Profile, type ServerMessage, type SnapRow } from '@iter/shared';
import type { Vector3 } from 'three';
import { sfx } from './audio.ts';
import { myToken } from './identity.ts';
import { current, lapGap, lapTime, saveBest } from './laps.ts';
import { banner, get, set, toast } from './store.ts';

/** What an avatar needs each frame. Mutated in place, never put in React state. */
export interface Body { x: number; y: number; z: number; yaw: number; anim: number; /** 4 is the spin, which only goal celebrations use. */
  emote: EmoteId | 4 | 0; emoteUntil: number; kickAt: number; levelAt: number; riding: boolean; /** Whether their lantern is lit. Everyone carries one in the woods. */ lantern: boolean;
  /** Where the right hand was last drawn, for the lantern. */ hand?: Vector3; /** Carried at the camp, in place of the lantern. */ held?: CampThing | undefined }
interface Snap { t: number; x: number; y: number; z: number; yaw: number; anim: number; riding: boolean }
export interface Remote extends Body { snaps: Snap[] }

export const me: Body & { speed: number; vy: number; seq: number; camYaw: number; camPitch: number } = { x: 0, y: 0, z: 0, yaw: 0, anim: 0, emote: 0, emoteUntil: 0, kickAt: 0, levelAt: -Infinity, riding: false, lantern: true, speed: 0, vy: 0, seq: 0, camYaw: Math.PI, camPitch: 0.16 };
/** Everyone else, plus the futsal bots under their negative ids. */
export const remotes = new Map<number, Remote>();
const remote = (x: number, y: number, z: number, yaw = 0, anim = 0, riding = false): Remote => ({ x, y, z, yaw, anim, emote: 0, emoteUntil: 0, kickAt: 0, levelAt: -Infinity, riding, lantern: true, snaps: [] });
export const ball = remote(0, 0, 0);

const INTERP_DELAY = 110;
const EMOTE_MS = 3200;
let ws: WebSocket | undefined;
let retry = 0;
let clockOffset = Infinity;
let lineKey = 0;
/** Kept in memory only, to stay an admin when the connection drops. */
let adminKey = '';

export function send(m: ClientMessage) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

export function adminLogin(key: string) {
  adminKey = key;
  send({ t: 'admin:login', key });
}

export function connect(profile: Profile) {
  set({ profile, status: 'connecting' });
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws = socket;
  const wanted = new URLSearchParams(location.search).get('room') ?? '';
  const room = /^[a-z0-9-]{1,24}$/.test(wanted) ? wanted : 'campus';
  socket.onopen = () => send({ t: 'join', ...profile, room, token: myToken() });
  socket.onmessage = (e) => handle(JSON.parse(e.data as string) as ServerMessage);
  socket.onclose = () => {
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
  set({ woods });
  for (const [id, r] of remotes) if (id > 0) unseen(r);
}
/** Out of sight until the server says where they are: they, or we, have just changed place. */
const unseen = (r: Remote) => { Object.assign(r, { y: -99, snaps: [] }); };
function addRemote(p: PlayerInfo) {
  const r = remote(p.x, p.y, p.z, p.yaw, p.anim, p.riding);
  r.lantern = p.lantern;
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
      clockOffset = Infinity;
      remotes.clear();
      for (const p of m.players) if (p.id === m.id) teleport(p);
        else addRemote(p);
      me.seq = 0;
      me.riding = false;
      me.lantern = true;
      if (adminKey) send({ t: 'admin:login', key: adminKey });
      return set({
        muteList: [], reports: null,
        riding: false, lap: null, record: m.record, race: timed(m.race), board: m.board, progress: m.progress, counts: m.counts,
         status: 'online', myId: m.id, players: m.players, notices: m.notices, rush: timed(m.rush),
      });
    }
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
      return teleport(m);
    case 'place': {
      const r = remotes.get(m.id);
      if (r) unseen(r);
      return set({ players: s.players.map((p) => (p.id === m.id ? { ...p, woods: m.woods } : p)) });
    }
    case 'lantern': {
      const b = bodyOf(m.id);
      if (b) b.lantern = m.on;
      return;
    }
    case 'camp':
      return heardCamp(m.camp);
    case 'emote':
      if (m.id !== s.myId) playEmote(remotes.get(m.id), m.emote);
      return;
    case 'chat': {
      const key = ++lineKey;
      if (m.id !== s.myId) sfx.message();
      set({ chat: [...s.chat, { key, id: m.id, name: m.name, text: m.text }].slice(-60), bubbles: { ...s.bubbles, [m.id]: { text: m.text, key } } });
      setTimeout(() => {
        const { [m.id]: shown, ...rest } = get().bubbles;
        if (shown?.key === key) set({ bubbles: rest });
      }, 5000);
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
    case 'muted':
      return set({ muteList: m.ids });
    case 'info':
      return toast(m.message);
    case 'reports':
      return set(m.all ? { reports: m.reports, toast: '' } : { reports: [...m.reports, ...(s.reports ?? [])] });
    case 'error':
      if (m.code === 'denied') adminKey = '';
      // Turned away while joining: closing the socket makes it try again, more slowly each time.
      if (m.code === 'rate' && s.status !== 'online') ws!.close();
      if (GOODBYE.some((c) => c === m.code)) {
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

function heardCamp(camp: CampState) {
  const held = new Map(camp.held);
  me.held = held.get(get().myId);
  for (const [id, r] of remotes) r.held = held.get(id);
  set({ camp: { ...camp, heard: performance.now() } });
}

const bodyOf = (id: number): Body | undefined => (id === get().myId ? me : remotes.get(id));
function playEmote(b: Body | undefined, id: Body['emote']) {
  if (b) Object.assign(b, { emote: id, emoteUntil: performance.now() + EMOTE_MS });
}
export function emote(id: EmoteId) {
  playEmote(me, id);
  send({ t: 'emote', id });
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
