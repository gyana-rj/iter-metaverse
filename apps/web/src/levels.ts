/** The three volume sliders and what they start at. At these, everything sounds as it was mixed. */
export const LEVELS = { ambience: 0.6, effects: 0.8, voices: 1 };
export type Channel = keyof typeof LEVELS;
/** How much louder or softer than mixed a slider at `level` makes its sounds. */
export const gainOf = (c: Channel, level: number) => level / LEVELS[c];

/** What was stored, with the default for anything missing or broken. */
export function readLevels(stored: string | null) {
  let old: unknown;
  try { old = JSON.parse(stored ?? 'null'); } catch { /* not ours: the defaults */ }
  const out = { ...LEVELS };
  for (const c of Object.keys(LEVELS) as Channel[]) { const v = (old as Partial<typeof LEVELS> | null | undefined)?.[c]; if (typeof v === 'number' && v >= 0 && v <= 1) out[c] = v; }
  return out;
}

/** The camp's music by metres from the fire: full in the circle, nothing from 30 m. */
export const musicReach = (d: number) => { const t = Math.max(0, Math.min(1, (d - 12) / 18)); return 1 - t * t * (3 - 2 * t); };
