import type { EmoteId } from '@iter/shared';
import { emote } from './net.ts';
import { get, set } from './store.ts';

/** Read by the local player each frame; written by the keyboard and the touch controls. */
export const input = { x: 0, y: 0, sprint: false, jump: false };
export const stick = { x: 0, y: 0 };
const keys = new Set<string>();

const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
const paused = () => typing() || get().modal !== 'none' || get().status !== 'online';
const axis = (pos: string[], neg: string[]) => Number(pos.some((k) => keys.has(k))) - Number(neg.some((k) => keys.has(k)));

export function readInput() {
  if (paused()) {
    keys.clear();
    Object.assign(input, { x: 0, y: 0, sprint: false, jump: false });
    return input;
  }
  input.x = axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) + stick.x;
  input.y = axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) + stick.y;
  input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.92;
  if (keys.has('Space')) input.jump = true;
  return input;
}

export function interact() {
  if (get().nearBoard) set({ modal: 'notices' });
}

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
    if (e.code === 'KeyE') interact();
  };
  const up = (e: KeyboardEvent) => keys.delete(e.code);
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
