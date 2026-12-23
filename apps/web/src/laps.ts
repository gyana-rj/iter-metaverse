import type { GhostPoint } from '@iter/shared';

/** Your own best lap, kept in this browser. */
export interface BestLap { ms: number; splits: number[]; ghost: GhostPoint[] }
const KEY = 'iter-best-lap';

export function loadBest(): BestLap | null {
  try {
    const b = JSON.parse(localStorage.getItem(KEY) ?? 'null') as BestLap | null;
    return b && b.ms > 0 && Array.isArray(b.splits) && Array.isArray(b.ghost) ? b : null;
  } catch {
    return null;
  }
}
export function saveBest(b: BestLap) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch { /* storage is off or full: the best still counts until the page closes */ }
}

/** The lap being ridden. Points are added every frame, so it stays out of React. */
export const current = { splits: [] as number[], ghost: [] as GhostPoint[] };
export const lapTime = (ms: number) => `${Math.floor(ms / 60_000)}:${(Math.floor(ms / 10) / 100 % 60).toFixed(2).padStart(5, '0')}`;
export const lapGap = (ms: number) => `${ms < 0 ? '−' : '+'}${(Math.abs(ms) / 1000).toFixed(2)}`;
