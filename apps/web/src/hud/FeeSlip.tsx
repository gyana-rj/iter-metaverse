import { FEES, FEES_TOTAL, NOT_A_RECEIPT, type PlayerInfo, academicSession } from '@iter/shared';
import { useEffect, useRef } from 'react';
import { campusNow } from '../clock.ts';
import { askFees, myPlace } from '../fees/state.ts';
import { set, useStore } from '../store.ts';
import { Dialog } from './Modals.tsx';

const rupees = (n: number) => `₹ ${n.toLocaleString('en-IN')}`;

/** The paper itself. The amounts are made up and nothing here can be paid with. */
export function Receipt({ paid, info }: { paid: boolean; info: PlayerInfo }) {
  const [branch, batch] = info.badge.split(' ');
  return (
    <section aria-label={paid ? 'Fee receipt' : 'Fee slip'} className="relative overflow-hidden rounded-xl bg-stone text-ink shadow-lg">
      <h3 className="flex justify-between gap-3 bg-[#1a55a8] px-4 py-2 font-semibold text-white short:py-1"><span>ITER Fee Counter</span><span>{paid ? 'Receipt' : 'Slip'}</span></h3>
      <div className="px-4 py-3 text-sm short:py-1.5 short:text-xs">
        <p className="font-semibold">Academic Session {academicSession(campusNow() ?? Date.now())}</p>
        <dl className="mt-1 grid grid-cols-[5rem_1fr] gap-y-0.5">{[['Name', info.name], ['Branch', branch], ['Batch', batch]].map(([k, v]) => <div key={k} className="contents"><dt className="opacity-70">{k}</dt><dd className="truncate">{v}</dd></div>)}</dl>
        <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-0.5 border-t border-ink/15 pt-2">
          {Object.entries(FEES).map(([k, n]) => <div key={k} className="contents"><dt>{k}</dt><dd className="tabular-nums">{rupees(n)}</dd></div>)}
          <dt className="mt-1 border-t border-ink/15 pt-1 font-semibold">Total, in pretend money</dt><dd className="mt-1 border-t border-ink/15 pt-1 font-semibold tabular-nums">{rupees(FEES_TOTAL)}</dd>
        </dl>
        {paid && <p className="absolute top-14 right-4 -rotate-12 rounded-lg border-4 border-[#b4291f] px-3 py-1 text-xl font-bold text-[#b4291f]">PAID</p>}
      </div>
      <p className="border-t border-ink/15 px-4 py-1.5 text-center text-xs font-semibold">{NOT_A_RECEIPT}</p>
    </section>
  );
}

/** The fee slip, and with the clerk's stamp on it the receipt. */
export function FeeSlip() {
  const paid = useStore((s) => s.slip === 'receipt'), mine = useStore((s) => s.players.find((p) => p.id === s.myId)), waiting = useStore((s) => !!myPlace(s.fees.lines, s.myId));
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  if (!mine) return null;
  return (
    <Dialog title={paid ? 'Fee receipt' : 'Fee slip'} wide>
      <div className="grid gap-4 short:grid-cols-[1.4fr_1fr]">
        <Receipt paid={paid} info={mine} />
        <div className="text-sm">
          <p className="opacity-90">{paid ? 'Your ID card now says "Fees paid". The guards at the Main Gate will notice.' : waiting ? 'You are in line. Walking away gives up your place.' : 'Join a line and you walk to your place by yourself. At the counter, give the slip to the clerk.'}</p>
          <button className="btn-main mt-3 w-full" ref={button} onClick={() => { if (!paid && !waiting) askFees('join'); set({ modal: 'none' }); }}>{paid || waiting ? 'Close' : 'Join a line'}</button>
        </div>
      </div>
    </Dialog>
  );
}

/** Where you are in the line. */
export function LineStatus() {
  const n = useStore((s) => myPlace(s.fees.lines, s.myId)?.n), lane = useStore((s) => myPlace(s.fees.lines, s.myId)?.lane), served = useStore((s) => s.fees.busy.includes(s.myId));
  if (n === undefined) return null;
  return <p role="status" className="glass absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1.5 text-sm font-semibold whitespace-nowrap short:top-2">Counter {lane! + 1}: {served ? 'the clerk has your slip' : n === 0 ? 'your turn' : `${n} ahead of you`}</p>;
}
