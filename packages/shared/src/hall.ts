import { BUILDINGS, type Solid } from './campusLayout.ts';

const BLOCK = BUILDINGS.find((b) => b.label === 'A-BLOCK')!;
/** A-Block's front wall, the one with its sign: the hall is measured from the middle of it. */
const [A, B] = [BLOCK.polygon[0]!, BLOCK.polygon[1]!], LONG = Math.hypot(B[0] - A[0], B[1] - A[1]), COS = (B[0] - A[0]) / LONG, SIN = -(B[1] - A[1]) / LONG;

/** The fee hall on A-Block's ground floor. `u` runs along the front wall and `v` into the building, in metres. */
export const HALL = {
  block: BLOCK.label, x: (A[0] + B[0]) / 2, z: (A[1] + B[1]) / 2, /** Of someone looking out of the door. */ yaw: Math.atan2(SIN, COS),
  u0: -7.2, u1: 7.9, v0: 0.6, /** The counters, and behind them the clerks. */ counter: 8.5, clerk: 9.9, v1: 11.6, ceiling: 3.3,
  door: { u0: -3.272, u1: -0.872, h: 2.7 },
} as const;
export const toHall = (x: number, z: number) => { const dx = x - HALL.x, dz = z - HALL.z; return { u: COS * dx - SIN * dz, v: -(SIN * dx + COS * dz) }; };
export const fromHall = (u: number, v: number) => ({ x: HALL.x + COS * u - SIN * v, z: HALL.z - SIN * u - COS * v });
/** On the floor that people can walk on, doorway included. */
export const inFeeHall = (x: number, z: number) => { const { u, v } = toHall(x, z); return v > 0 && v < HALL.counter && u > HALL.u0 && u < HALL.u1 && (v > HALL.v0 || (u > HALL.door.u0 && u < HALL.door.u1)); };

/** The three lines, by the `u` of their middle. Rails run between them. */
export const LANES = [1.4, 3.8, 6.2] as const;
export const LINE_RAILS = { u: [0.2, 2.6, 5], v0: 2.6, v1: 7.2 } as const;
/** Places in one line, the first at the counter. */
export const PLACES = 7;
export const placeAt = (lane: number, n: number) => ({ u: LANES[lane]!, v: 7.85 - n * 0.85 });
/** Where the fee slips lie. */
export const SLIP_DESK = { u: -5.7, v: 4.8 } as const;

const { u0, u1, v0, counter, door } = HALL, H = BLOCK.height;
/** The outline leans a little, so the walls at the sides are cut into strips. */
const sides = [0, 1, 2, 3].flatMap((i): Solid[] => { const a = v0 + i * 3.14, b = a + 3.14, k = (a + b) / 2 / 12.9; return [[-LONG / 2 + 0.39 * k, a, u0, b, H], [u1, a, LONG / 2 + 0.7 * k, b, H]]; });
/** Walls and furniture as [u0, v0, u1, v1, height]. They stand in place of A-Block's own colliders. */
export const HALL_SOLIDS: readonly Solid[] = [
  [-LONG / 2, 0, door.u0, v0, H], [door.u1, 0, LONG / 2, v0, H], ...sides, [u0 - 0.1, counter, u1 + 0.1, 12.9, H],
  ...LINE_RAILS.u.map((u): Solid => [u - 0.04, LINE_RAILS.v0, u + 0.04, LINE_RAILS.v1, 1]),
  [u0, 3.6, -6.35, 6, 0.8], [-6.4, 7.75, -3, 8.2, 0.85], [u0, 0.9, -6.75, 3, 0.85],
];
/** The boxes of the solid building, which the hall replaces. */
export const inBlock = ([x0, z0, x1, z1]: Solid) => BLOCK.boxes.some((b) => b[0] === x0 && b[1] === z0 && b[2] === x1 && b[3] === z1);
export const nearBlock = (x: number, z: number) => Math.hypot(x - HALL.x, z - HALL.z) < 18;
/** Above the ceiling or the top of the door. For the camera. */
export const hitsHallCeiling = (x: number, z: number, y: number) => {
  if (y > H || !nearBlock(x, z)) return false;
  const { u, v } = toHall(x, z);
  return v > -0.2 && v < 13 && Math.abs(u) < LONG / 2 && y > (v < v0 + 0.3 ? door.h : HALL.ceiling) - 0.25;
};

/** Pretend money, the same for everybody. */
export const FEES = { Tuition: 4_200, Library: 300, Exam: 500 } as const;
export const FEES_TOTAL = Object.values(FEES).reduce((s, n) => s + n, 0);
export const NOT_A_RECEIPT = 'Game receipt, not valid for any real payment';
/** "2026-27", by the calendar in India. A session begins on 1 July. */
export function academicSession(now: number) {
  const d = new Date(now + 5.5 * 3_600_000), y = d.getUTCFullYear() - (d.getUTCMonth() < 6 ? 1 : 0);
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}
/** How long the clerk takes to check and stamp. */
export const STAMP_MS = 3_500;
/** Who is in each line, first at the counter; people from the campus who are not players have negative ids. `busy` is who is being served, and `token` what the display shows. */
export interface FeeLines { lines: number[][]; busy: number[]; token: number[] }
