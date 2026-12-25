import type { Board, CampState, Counts, FutsalState, LapRecord, Notice, PlayerInfo, Profile, Progress, RaceState, Report, RushState } from '@iter/shared';
import { create } from 'zustand';
import { type BestLap, loadBest } from './laps.ts';

/** UI and low-rate state only. Anything that changes every frame lives in `me` and `remotes` (net.ts). */
export interface ChatLine { key: number; id: number; name: string; text: string }
export type Quality = 'high' | 'balanced' | 'low';
/** Things you can do right here; see ACTIONS in input.ts. */
export type Action = 'board' | 'ranks' | 'futsal' | 'ride' | 'dismount' | 'race' | 'ghost-mine' | 'ghost-record' | 'lantern' | 'log' | 'feed';
export type Modal = 'none' | 'notices' | 'help' | 'ranks' | 'people' | 'person';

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
  /** In The Woods instead of on campus. */
  woods: boolean;
  /** The forest is on screen, so the fog may clear. */
  woodsReady: boolean;
  atStart: boolean;
  /** The campsite, and when it was heard: the fire burns on from there. */
  camp: CampState & { heard: number };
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
  evening: boolean;
  touch: boolean;
  quality: Quality;
  muted: boolean;
  modal: Modal;
  /** Who the 'person' box is about. They may have left. */
  person: { id: number; name: string } | null;
  /** Players you have muted for yourself. */
  muteList: number[];
  /** Null unless you are an admin. */
  reports: Report[] | null;
  actions: Action[];
  toast: string;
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
  woods: false,
  woodsReady: false,
  atStart: false,
  camp: { fuel: 1, held: [], heard: 0 },
  lap: null,
  best: loadBest(),
  record: null,
  ghost: 'mine',
  race: { phase: 'idle', remainMs: 0, racers: [], endsAt: 0 },
  board: { laps: [], scorers: [], hostels: [] },
  counts: { futsal: 0, 'race-start': 0 },
  guide: null,
  progress: null,
  banner: null,
  evening: false,
  touch,
  quality: touch ? 'balanced' : 'high',
  muted: false,
  modal: 'none',
  person: null,
  muteList: [],
  reports: null,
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
