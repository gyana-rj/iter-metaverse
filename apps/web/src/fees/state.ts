import { LANES, type FeeLines, type ServerMessage, SLIP_DESK, inFeeHall, placeAt, toHall } from '@iter/shared';
import { sfx } from '../audio.ts';
import { bubble, me, send } from '../net.ts';
import { type Action, get, set, toast } from '../store.ts';

/** The clerks talk through the same bubbles as players. */
export const CLERK_ID = -951;
export const askFees = (act: 'slip' | 'join' | 'leave' | 'pay') => send({ t: 'fees', act });

/** My line and place in it. */
export function myPlace(lines = get().fees.lines, id = get().myId): { lane: number; n: number } | undefined {
  for (const [lane, l] of lines.entries()) { const n = l.indexOf(id); if (n >= 0) return { lane, n }; }
  return undefined;
}
/** Walking to the line by yourself: on from the moment you join until you arrive or take over. */
export const walk = { on: false };

export function heardLines({ lines, busy, token }: FeeLines) { set({ fees: { lines, busy, token } }); }

const CUT = ['Nice try! The line begins back there.', 'Even the Director waits in this line.', 'That was smooth. The back of the line is smoother.', 'The line saw that. The line never forgets.'];
let cuts = 0;
export function heardFee(e: Extract<ServerMessage, { t: 'fee' }>['e']) {
  const lane = myPlace()?.lane ?? 0, clerk = (text: string) => bubble(CLERK_ID - lane, text), name = get().players.find((p) => p.id === get().myId)?.name;
  if (e === 'slip') { sfx.pickup(); set({ slip: 'slip', modal: 'slip' }); }
  if (e === 'joined') { walk.on = true; }
  if (e === 'stamping') clerk('Slip, please. One moment.');
  if (e === 'receipt') {
    sfx.stamp();
    clerk(`Here is your receipt, ${name}. Next, please!`);
    set({ slip: 'receipt', modal: 'slip' });
  }
  if (e === 'cut') { walk.on = true; toast(CUT[cuts++ % CUT.length]!, 4500); }
  if (e === 'late') toast('The clerk called the next person. Join the line again when you are ready.', 5000);
  if (e === 'gone') toast('You left the line');
  if (e === 'gone' || e === 'late') walk.on = false;
  if (e === 'visitor') toast('Only students pay fees. You are welcome to look around!', 5000);
  if (e === 'no-slip') { set({ slip: 'none' }); toast('Take a fee slip at the desk on the left first', 4500); } // the slips are thrown away once the hall is empty
  if (e === 'full') toast('Every line is full. Have a seat and try again in a moment.', 4500);
}

/** What can be done where I stand. */
export function feeActions(): Action[] {
  if (get().woods || !inFeeHall(me.x, me.z)) return [];
  const { u, v } = toHall(me.x, me.z), at = myPlace(), s = get();
  if (at) {
    const spot = placeAt(at.lane, at.n), ready = at.n === 0 && !s.fees.busy.includes(s.myId) && Math.hypot(u - spot.u, v - spot.v) < 1.4;
    return ready ? ['pay', 'unqueue'] : ['unqueue'];
  }
  if (s.slip !== 'receipt' && v > 7 && LANES.some((l) => Math.abs(u - l) < 1.1)) return ['pay'];
  if (Math.hypot(u - SLIP_DESK.u, v - SLIP_DESK.v) < 2.2 && s.slip !== 'slip') return ['slip'];
  return s.slip === 'slip' ? ['queue'] : [];
}
