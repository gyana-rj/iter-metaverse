import { KICK_CHARGE, NOTICEBOARD, onPitch, type EmoteId } from '@iter/shared';
import { emote, kick, me, send } from './net.ts';
import { type Action, get, set } from './store.ts';

/** Read by the local player each frame; written by the keyboard and the touch controls. */
export const input = { x: 0, y: 0, sprint: false, jump: false };
export const stick = { x: 0, y: 0 };
/** When the kick was pressed; 0 while it is not held. */
export const charge = { at: 0 };
export const chargePower = () => (charge.at ? Math.min(1, (performance.now() - charge.at) / KICK_CHARGE) : 0);
const keys = new Set<string>();

const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
const paused = () => typing() || get().modal !== 'none' || get().status !== 'online';
const axis = (pos: string[], neg: string[]) => Number(pos.some((k) => keys.has(k))) - Number(neg.some((k) => keys.has(k)));

export function readInput() {
  if (paused()) {
    keys.clear();
    charge.at = 0;
    Object.assign(input, { x: 0, y: 0, sprint: false, jump: false });
    return input;
  }
  input.x = axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) + stick.x;
  input.y = axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) + stick.y;
  input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.92;
  if (keys.has('Space')) input.jump = true;
  if (get().onPitch) input.jump = false; // Space kicks here
  return input;
}

export const inMatch = () => get().futsal.slots.some((s) => s.id === get().myId);
export function pressKick() {
  if (!charge.at && get().onPitch && inMatch()) charge.at = performance.now();
}
export function releaseKick() {
  if (charge.at) kick(chargePower());
  charge.at = 0;
}

/** Everything that depends on where you stand: a key on desktop, a button on touch. */
export const ACTIONS: Record<Action, { key: string; label: string; run: () => void }> = {
  futsal: { key: 'E', label: 'Join match', run: () => send({ t: 'futsal:join' }) },
  board: { key: 'E', label: 'Read notices', run: () => set({ modal: 'notices' }) },
};
/** Called every frame; only touches the store when something changed. */
export function updateActions() {
  const s = get(), pitch = onPitch(me.x, me.z);
  if (pitch !== s.onPitch) set({ onPitch: pitch });
  const list: Action[] = [];
  if (pitch && !inMatch()) list.push('futsal');
  if (Math.hypot(me.x - NOTICEBOARD.x, me.z - NOTICEBOARD.z) < 4.5) list.push('board');
  if (list.join() !== s.actions.join()) set({ actions: list });
}
const act = (code: string) => get().actions.map((a) => ACTIONS[a]).find((a) => `Key${a.key}` === code)?.run();

export function listenKeyboard() {
  const down = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      set({ modal: 'none' });
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    if (paused() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
      e.preventDefault();
      window.dispatchEvent(new Event('focus-chat'));
      return;
    }
    if (e.code.startsWith('Arrow') || e.code === 'Space') {
      e.preventDefault();
      // Otherwise Space would re-press the last clicked HUD button.
      (document.activeElement as HTMLElement | null)?.blur();
    }
    keys.add(e.code);
    if (e.repeat) return;
    const n = /^Digit([123])$/.exec(e.code)?.[1];
    if (n) emote(Number(n) as EmoteId);
    if (e.code === 'Space') pressKick();
    act(e.code);
  };
  const up = (e: KeyboardEvent) => {
    keys.delete(e.code);
    if (e.code === 'Space') releaseKick();
  };
  const clear = () => keys.clear();
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', clear);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', clear);
  };
}
