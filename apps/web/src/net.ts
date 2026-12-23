import { ANIM, KICK_REACH, TEAMS, type ClientMessage, type EmoteId, type PlayerInfo, type Profile, type ServerMessage, type SnapRow } from '@iter/shared';
import { sfx } from './audio.ts';
import { banner, get, set, toast } from './store.ts';

/** What an avatar needs each frame. Mutated in place, never put in React state. */
export interface Body { x: number; y: number; z: number; yaw: number; anim: number; emote: EmoteId | 0; emoteUntil: number; kickAt: number }
interface Snap { t: number; x: number; y: number; z: number; yaw: number; anim: number }
export interface Remote extends Body { snaps: Snap[] }

export const me = { x: 0, y: 0, z: 0, yaw: 0, anim: 0, emote: 0 as EmoteId | 0, emoteUntil: 0, kickAt: 0, vy: 0, seq: 0, camYaw: Math.PI, camPitch: 0.16 };
/** Everyone else, plus the futsal bots under their negative ids. */
export const remotes = new Map<number, Remote>();
const remote = (x: number, y: number, z: number, yaw = 0, anim = 0): Remote => ({ x, y, z, yaw, anim, emote: 0, emoteUntil: 0, kickAt: 0, snaps: [] });
export const ball = remote(0, 0, 0);

const INTERP_DELAY = 110;
const EMOTE_MS = 3200;
let ws: WebSocket | undefined;
let retry = 0;
let clockOffset = Infinity;
let lineKey = 0;

export function send(m: ClientMessage) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
}

export function connect(profile: Profile) {
  set({ profile, status: 'connecting' });
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws = socket;
  const wanted = new URLSearchParams(location.search).get('room') ?? '';
  const room = /^[a-z0-9-]{1,24}$/.test(wanted) ? wanted : 'campus';
  socket.onopen = () => send({ t: 'join', ...profile, room });
  socket.onmessage = (e) => handle(JSON.parse(e.data as string) as ServerMessage);
  socket.onclose = () => {
    remotes.clear();
    set({ status: 'connecting', players: [], bubbles: {} });
    setTimeout(() => connect(profile), Math.min(8000, 500 * 2 ** retry++));
  };
}

function teleport(p: { x: number; y: number; z: number; yaw: number }) {
  const far = Math.hypot(p.x - me.x, p.z - me.z) > 6;
  Object.assign(me, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vy: 0 });
  if (far) me.camYaw = p.yaw + Math.PI;
}
const addRemote = (p: PlayerInfo) => remotes.set(p.id, remote(p.x, p.y, p.z, p.yaw, p.anim));
function pushSnap(r: Remote | undefined, t: number, [, x, y, z, yaw, anim]: SnapRow) {
  if (!r) return;
  r.snaps.push({ t, x, y, z, yaw, anim });
  if (r.snaps.length > 20) r.snaps.shift();
}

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
      return set({ status: 'online', myId: m.id, players: m.players, notices: m.notices, rush: { ...m.rush, endsAt: performance.now() + m.rush.remainMs } });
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
      if (m.rush.phase === 'countdown') sfx.countdown();
      if (m.rush.phase === 'running') sfx.start();
      if (m.rush.phase === 'podium') sfx.finish();
      return set({ rush: { ...m.rush, endsAt: performance.now() + m.rush.remainMs } });
    case 'rush:pickup':
      if (m.playerId === s.myId) sfx.pickup();
      return set({ rush: { ...s.rush, scores: m.scores, relics: s.rush.relics.map((r) => (r.id === m.relicId ? m.relic : r)) } });
    case 'futsal': {
      const { futsal } = m, was = s.futsal.phase;
      if (futsal.phase !== was && ['countdown', 'golden', 'result'].includes(futsal.phase)) sfx.whistle();
      for (const id of remotes.keys()) if (id < 0 && !futsal.slots.some((b) => b.id === id)) remotes.delete(id);
      for (const { id } of futsal.slots) if (id < 0 && !remotes.has(id)) remotes.set(id, remote(...futsal.ball));
      if (!futsal.slots.length) Object.assign(ball, { x: futsal.ball[0], y: futsal.ball[1], z: futsal.ball[2], snaps: [] });
      return set({ futsal: { ...futsal, endsAt: performance.now() + futsal.remainMs } });
    }
    case 'futsal:snap':
      pushSnap(ball, m.time, [0, ...m.ball, 0, 0]);
      for (const row of m.bots) pushSnap(remotes.get(row[0]), m.time, row);
      return;
    case 'futsal:goal':
      sfx.goal();
      banner(m.own ? `Own goal! ${TEAMS[m.team].name} score` : `GOAL! ${m.name}`, TEAMS[m.team].color);
      if (!m.own) playEmote(m.id === s.myId ? me : remotes.get(m.id), 2);
      return;
    case 'futsal:kick':
      if (m.id === s.myId) return; // already shown when the key was released
      swing(remotes.get(m.id));
      if (Math.hypot(ball.x - me.x, ball.z - me.z) < 30) sfx.kick();
      return;
    case 'error':
      if (m.code === 'full') {
        ws!.onclose = null;
        ws!.close();
        set({ status: 'offline', profile: null });
      }
      return toast(m.message);
  }
}

function playEmote(b: Body | undefined, id: EmoteId) {
  if (b) Object.assign(b, { emote: id, emoteUntil: performance.now() + EMOTE_MS });
}
export function emote(id: EmoteId) {
  playEmote(me, id);
  send({ t: 'emote', id });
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
    if (r.anim === ANIM.walk || r.anim === ANIM.run) r.emote = 0;
  }
}
/** Shortest signed turn from a to b. */
export const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
