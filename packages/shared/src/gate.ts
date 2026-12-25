import { BOUNDS, type Solid } from './campusLayout.ts';

/** Where people wait who have not shown a card today: the road outside the Main Gate, west of BH-7. */
export const YARD = { east: -11.2, north: -102 } as const;
export const inYard = (x: number, z: number) => x <= YARD.east && z <= YARD.north;
/** The other ways round the gate, closed for everybody. The gate itself is the only opening left. */
export const GATE_FENCES: readonly { name: string; solid: Solid }[] = [
  { name: 'west', solid: [BOUNDS[0], -101.4, -37.9, -101, 2.2] },
  { name: 'tower', solid: [-30.5, -101.4, -29.2, -101, 2.2] },
  { name: 'east road', solid: [-17.8, -101.4, -10.9, -101, 2.2] },
  { name: 'south', solid: [-11.15, BOUNDS[1], -10.8, -130.2, 2.2] },
];

/** The booth and the desk beside the barrier. */
export const GATE_FURNITURE: readonly Solid[] = [[-30.85, -106.25, -28.75, -104.35, 2.5], [-19.15, -103.85, -17.85, -103.15, 0.8]];

export const BARRIER = { x: -23.5, z: -101.9 } as const;
/** Close enough to talk to a guard. */
export const atBarrier = (p: { x: number; z: number }) => Math.hypot(p.x - BARRIER.x, p.z - BARRIER.z) < 7;
/** How long a guard looks at a card. */
export const CHECK_MS = 2_000;
/** Whoever has stood at the barrier this long is let in, whatever went wrong. */
export const LET_IN_MS = 20_000;
/** How long "Show my ID" holds the card up. */
export const SHOW_MS = 12_000;

export const PASS_REASONS = { friend: 'Meeting a friend', tour: 'Campus tour', event: 'Event', other: 'Other' } as const;
export type PassReason = keyof typeof PASS_REASONS;
/** What someone showed at the gate. */
export interface Pass { card: 'college' | 'visitor'; reason?: PassReason }
export const NOT_REAL = 'Game card, not a real ID';
