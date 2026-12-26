import { QUIET, type Danger, type Power, type Seated, type LightState, type Board, type CampState, type Counts, type FeeLines, type FutsalState, type LapRecord, type Notice, type PlayerInfo, type Profile, type Progress, type RaceState, type Report, type RushState, type ItemId, type ShopId, type Wallet } from '@iter/shared';
import { create } from 'zustand';
import { type BestLap, loadBest } from './laps.ts';
import { type Channel, type LEVELS, readLevels } from './levels.ts';

/** UI and low-rate state only. Anything that changes every frame lives in `me` and `remotes` (net.ts). */
export interface ChatLine { key: number; id: number; name: string; text: string; camp: boolean; guardian?: true | undefined }
export type Quality = 'high' | 'balanced' | 'low';
/** Things you can do right here; see ACTIONS in input.ts. */
export type Action = 'bus-on' | 'bus-off' | 'bus-seat' | 'shop' | 'bite' | 'take' | 'read' | 'away' | 'ice-down' | 'board' | 'ranks' | 'futsal' | 'ride' | 'dismount' | 'race' | 'ghost-mine' | 'ghost-record' | 'lantern' | 'log' | 'feed' | 'sit' | 'camp' | 'agree' | 'over' | 'out' | 'eat' | 'pass' | 'sip' | 'cheers' | 'strum' | 'down' | 'end' | 'gasp' | 'laugh' | 'clap' | 'brand' | 'douse' | 'show-pass' | 'see-card' | 'slip' | 'queue' | 'pay' | 'unqueue';
export type Modal = 'none' | 'bus' | 'shop' | 'paper' | 'notices' | 'help' | 'ranks' | 'people' | 'person' | 'camp' | 'photo' | 'voice' | 'gate' | 'pass' | 'card' | 'slip' | 'announce';

interface State {
  status: 'offline' | 'connecting' | 'online';
  profile: Profile | null;
  myId: number;
  players: PlayerInfo[];
  chat: ChatLine[];
  bubbles: Record<number, { text: string; key: number }>;
  notices: Notice[];
  rush: RushState & { endsAt: number };
  futsal: FutsalState & { endsAt: number };
  /** Close enough to the pitch to want the score. */
  nearMatch: boolean;
  onPitch: boolean;
  riding: boolean;
  /** Every player in a college bus. */
  seats: Seated[];
  /** In The Woods instead of on campus. */
  woods: boolean;
  /** What this player chose at the Back Gate: scares, or calm mode. Null until they have. */
  courage: 'scary' | 'calm' | null;
  /** Light the Way, and when it was heard. */
  light: LightState & { heard: number };
  /** When the lantern you stand at will burn, by performance.now(); 0 while you light none. */
  lighting: { from: number; to: number } | null;
  /** The forest is on screen, so the fog may clear. */
  woodsReady: boolean;
  atStart: boolean;
  /** The lines at the Fee Counter, while near it, and my own paper. */
  fees: FeeLines;
  slip: 'none' | 'slip' | 'receipt';
  /** My pretend coins and what I own. */
  wallet: Wallet;
  /** The players in each shop's line, and when the first one's order is ready, by performance.now(). */
  counters: Partial<Record<ShopId, { line: [id: number, item: ItemId][]; ready: number }>>;
  /** The campsite, and when it was heard: the fire burns on from there. */
  camp: CampState & { heard: number };
  /** Voice chat, as far as this player is concerned. `live` means the microphone is being sent right now. */
  voice: { on: boolean; asking: boolean; live: boolean; always: boolean; speaking: number[] };
  /** How loud each person's voice is for me, 1 unless changed. */
  volumes: Record<number, number>;
  /** Within reach of the fire, where the camp's own chat and voice are. */
  atCamp: boolean;
  /** Which of CHORDS the guitar plays next. */
  chord: number;
  /** The last group photo, with and without names. */
  photo: { plain: string; named: string } | null;
  /** Small pictures over people's heads. */
  reactions: Record<number, { n: number; key: number }>;
  /** The lap in progress. `gap` is the last split against your best, in ms. */
  lap: { startedAt: number; next: number; gap: number | null } | null;
  best: BestLap | null;
  record: LapRecord | null;
  ghost: 'mine' | 'record';
  race: RaceState & { endsAt: number };
  board: Board;
  counts: Counts;
  /** Step of the first-visit guide, or null when it is over. */
  guide: number | null;
  progress: Progress | null;
  banner: { text: string; color: string } | null;
  /** Lamps, windows and signs are lit. Lighting.tsx sets it from the hour. */
  evening: boolean;
  /** Whose hour the light follows. Only my own view: the clock and the schedule stay the campus's. */
  view: 'campus' | 'day' | 'evening';
  touch: boolean;
  quality: Quality;
  muted: boolean;
  /** The volume sliders, 0 to 1. */
  levels: typeof LEVELS;
  modal: Modal;
  /** Who the 'person' box is about. They may have left. */
  person: { id: number; name: string } | null;
  /** Players you have muted for yourself. */
  muteList: number[];
  /** Null unless you are an admin. */
  reports: Report[] | null;
  /** Null unless you are the owner. `look` is false while you play as a normal student. */
  owner: { look: boolean } | null;
  /** The Guardian's own: when each power is back, by performance.now(), people saved, and whether today's momos are still to give. */
  powers: { at: Record<Power, number>; saved: number; momos: boolean } | null;
  /** Who is being hunted. Only ever filled for the Guardian. */
  danger: Danger[];
  /** The Guardian's gold message, and their call to come over. */
  announce: { name: string; text: string } | null;
  invite: { name: string; woods: boolean; until: number } | null;
  actions: Action[];
  toast: string;
}

const COURAGE = 'iter-woods';
function loadCourage() {
  try { const c = localStorage.getItem(COURAGE); return c === 'scary' || c === 'calm' ? c : null; } catch { return null; } // storage can be blocked
}
/** Remembered on this device. net.ts tells the server. */
export function saveCourage(c: 'scary' | 'calm') {
  try { localStorage.setItem(COURAGE, c); } catch { /* it still holds until the page closes */ }
  useStore.setState({ courage: c });
}
const VOLUME = 'iter-levels';
function loadLevels() { try { return readLevels(localStorage.getItem(VOLUME)); } catch { return readLevels(null); } }
/** Remembered on this device. */
export function saveLevel(c: Channel, level: number) {
  const levels = { ...get().levels, [c]: level };
  set({ levels });
  try { localStorage.setItem(VOLUME, JSON.stringify(levels)); } catch { /* it still holds until the page closes */ }
}
const touch = matchMedia('(pointer: coarse)').matches;

export const useStore = create<State>(() => ({
  status: 'offline',
  profile: null,
  myId: 0,
  players: [],
  chat: [],
  bubbles: {},
  notices: [],
  rush: { phase: 'idle', remainMs: 0, relics: [], scores: [], endsAt: 0 },
  futsal: { phase: 'warmup', remainMs: 0, score: [0, 0], slots: [], ball: [0, 0, 0], endsAt: 0 },
  nearMatch: false,
  onPitch: false,
  riding: false,
  seats: [],
  woods: false,
  courage: loadCourage(),
  light: { lanterns: [], ms: 0, done: false, heard: 0 },
  lighting: null,
  woodsReady: false,
  atStart: false,
  fees: { lines: [], busy: [], token: [] },
  slip: 'none',
  wallet: { coins: 0, own: [] },
  counters: {},
  camp: { ...QUIET, heard: 0 },
  voice: { on: false, asking: false, live: false, always: false, speaking: [] },
  volumes: {},
  atCamp: false,
  chord: 0,
  photo: null,
  reactions: {},
  lap: null,
  best: loadBest(),
  record: null,
  ghost: 'mine',
  race: { phase: 'idle', remainMs: 0, racers: [], endsAt: 0 },
  board: { laps: [], scorers: [], hostels: [], solo: [], group: [] },
  counts: { futsal: 0, 'race-start': 0 },
  guide: null,
  progress: null,
  banner: null,
  evening: false,
  view: 'campus',
  touch,
  quality: touch ? 'balanced' : 'high',
  muted: false,
  levels: loadLevels(),
  modal: 'none',
  person: null,
  muteList: [],
  reports: null,
  owner: null,
  powers: null,
  danger: [],
  announce: null,
  invite: null,
  actions: [],
  toast: '',
}));

export const set = useStore.setState;
export const get = useStore.getState;

let toastTimer = 0;
export function toast(message: string, ms = 3000) {
  set({ toast: message });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => set({ toast: '' }), ms);
}

let bannerTimer = 0;
/** Big short-lived headline, such as a goal. */
export function banner(text: string, color = '#f2b134') {
  set({ banner: { text, color } });
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => set({ banner: null }), 2500);
}

/** It is always night in the woods, for everyone, whatever the hour. */
export const isDark = (s: State) => s.evening || s.woods;
