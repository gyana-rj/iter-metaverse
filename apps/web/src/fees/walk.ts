import { LINE_RAILS } from '@iter/shared';

export interface Spot { u: number; v: number }
/** The strip between the front wall and the rails, where everyone finds their line. */
const FOYER = 1.75;
/** The next corner on the way to a place in a line: out of wherever you are, along the foyer, then up between the rails. */
export function route(from: Spot, to: Spot): Spot {
  if (from.v < 0.9) return { u: DOORSTEP.u, v: FOYER }; // still in the doorway
  if (Math.abs(from.u - to.u) < 0.45) return to;
  return from.v > LINE_RAILS.v0 - 0.5 ? { u: from.u, v: FOYER } : { u: to.u, v: from.v };
}
/** From the counter, past the ends of the rails and out of the door. */
export const EXIT: readonly Spot[] = [{ u: -0.7, v: 7.75 }, { u: -2.07, v: 1.4 }, { u: -2.07, v: -2.6 }];
export const DOORSTEP: Spot = { u: -2.07, v: -2.4 };

/** The regulars worth drawing where drawing is dear: the first two of each line, and whoever stands in front of a player. Nobody then seems to wait behind an empty space. */
export const mustShow = (line: readonly number[]) => { const last = line.findLastIndex((id) => id > 0); return line.filter((id, n) => id < 0 && (n < 2 || n < last)); };

export const JOKES = [
  'My attendance is lower than my phone battery.',
  'I came for the fees. I stayed because of the fan.',
  'This line moves faster than the campus wifi.',
  'First year I stood here with hope. Now I bring snacks.',
  'The form asked for my signature in three places. I have two signatures.',
  'My plan was to sleep until ten. The line had other plans.',
  'If I reach the counter and it is lunch time, tell my story.',
  'I told my mother I am in line. She asked, in line with what?',
  'Exam fee paid. Exam preparation, not so much.',
  'The library fee is fair. That is where I nap.',
  'Somebody said there is a faster line. There is always a faster line.',
  'My roommate said, go early. My roommate is still asleep.',
] as const;
