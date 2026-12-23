import { useState } from 'react';
import { get } from '../store.ts';

const KEY = 'iter-panels';
function saved(): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; }
}

/** A HUD panel that starts closed. Desktop remembers which ones the player left open; phones always start clear. */
export function usePanel(name: 'chat' | 'travel' | 'settings') {
  const { touch } = get(), [open, setOpen] = useState(() => !touch && saved()[name] === true);
  return [open, (next: boolean) => {
    setOpen(next);
    if (touch) return;
    try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), [name]: next })); } catch { /* private browsing: it just starts closed */ }
  }] as const;
}
