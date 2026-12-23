import type { Notice, PlayerInfo, Profile, RushState } from '@iter/shared';
import { create } from 'zustand';

/** UI and low-rate state only. Anything that changes every frame lives in `me` and `remotes` (net.ts). */
export interface ChatLine { key: number; id: number; name: string; text: string }
export type Quality = 'high' | 'balanced';
export type Modal = 'none' | 'notices' | 'help';

interface State {
  status: 'offline' | 'connecting' | 'online';
  profile: Profile | null;
  myId: number;
  players: PlayerInfo[];
  chat: ChatLine[];
  bubbles: Record<number, { text: string; key: number }>;
  notices: Notice[];
  rush: RushState & { endsAt: number };
  evening: boolean;
  touch: boolean;
  quality: Quality;
  muted: boolean;
  modal: Modal;
  nearBoard: boolean;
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
  evening: false,
  touch,
  quality: touch ? 'balanced' : 'high',
  muted: false,
  modal: 'none',
  nearBoard: false,
  toast: '',
}));

export const set = useStore.setState;
export const get = useStore.getState;

let toastTimer = 0;
export function toast(message: string) {
  set({ toast: message });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => set({ toast: '' }), 3000);
}
