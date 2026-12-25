import { NOT_REAL, PASS_REASONS, type Pass, type PassReason, type PlayerInfo } from '@iter/shared';
import { useEffect, useRef } from 'react';
import { send } from '../net.ts';
import { GUARD_ID } from '../gate/state.ts';
import { set, useStore } from '../store.ts';
import { Dialog } from './Modals.tsx';
import { Portrait } from './StudentPreview.tsx';

/** A card made from what the player typed on the join screen. It never asks for or shows anything else. */
export function IdCard({ info, pass }: { info: PlayerInfo; pass: Pass }) {
  const [branch, batch] = info.badge.split(' '), visitor = pass.card === 'visitor';
  const rows = visitor ? [['Visit', PASS_REASONS[pass.reason ?? 'other']], ['Valid', 'Today']] : [['Branch', branch], ['Batch', batch], ['Hostel', info.hostel], ...(info.fees ? [['Fees', 'Fees paid']] : [])];
  return (
    <section aria-label={visitor ? 'Visitor pass' : 'College ID card'} className="overflow-hidden rounded-xl bg-stone text-ink shadow-lg">
      <h3 className={`px-4 py-2 font-semibold text-white ${visitor ? 'bg-[#9a5514]' : 'bg-[#1a55a8]'}`}>{visitor ? 'Visitor pass' : 'ITER student card'}</h3>
      <div className="grid grid-cols-[6rem_1fr] gap-4 p-4">
        <Portrait color={info.color} hair={info.hair} skin={info.skin} />
        <div className="min-w-0 text-sm">
          <p className="truncate text-lg font-semibold">{info.name}</p>
          <dl className="mt-1 grid grid-cols-[4rem_1fr] gap-y-0.5">{rows.map(([k, v]) => <div key={k} className="contents"><dt className="opacity-70">{k}</dt><dd>{v}</dd></div>)}</dl>
        </div>
      </div>
      <p className="border-t border-ink/15 px-4 py-1.5 text-center text-xs font-semibold">{NOT_REAL}</p>
    </section>
  );
}

/** At the barrier: which card to show. One press for either. */
export function ChoosePass() {
  const mine = useStore((s) => s.players.find((p) => p.id === s.myId)), first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []); // so that E and then Enter is enough
  if (!mine) return null;
  const show = (card: Pass['card'], reason?: PassReason) => { send({ t: 'gate', card, ...(reason && { reason }) }); set({ modal: 'none' }); };
  return (
    <Dialog title="ID card or gate pass, please" wide>
      <div className="grid gap-5 short:grid-cols-2 short:gap-4">
        <div>
          <IdCard info={mine} pass={{ card: 'college' }} />
          <button className="btn-main mt-3 w-full" ref={first} onClick={() => show('college')}>Show my college ID</button>
        </div>
        <div>
          <h3 className="text-sm font-semibold">Not a student? Take a visitor pass</h3>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
            {Object.entries(PASS_REASONS).map(([k, text]) => <button key={k} className="btn !py-2.5" onClick={() => show('visitor', k as PassReason)}>{text}</button>)}
          </div>
          <p className="mt-3 text-xs opacity-75">Visitors can do everything students can. The guards ask once a day.</p>
        </div>
      </div>
    </Dialog>
  );
}

/** Someone's card up close: a friend's who holds it up, or your own. */
export function CardView() {
  const who = useStore((s) => s.players.find((p) => p.id === s.person?.id)), mine = useStore((s) => s.person?.id === s.myId);
  if (!who?.pass) return null;
  return <Dialog title={mine ? 'My ID' : `${who.name}'s ID`}><IdCard info={who} pass={who.pass} />{mine && <p className="mt-3 text-sm opacity-80">You are holding it up. Friends close to you can look at it.</p>}</Dialog>;
}

/** From Settings. */
export function ShowMyId() {
  const mine = useStore((s) => s.players.find((p) => p.id === s.myId));
  if (!mine?.pass) return null;
  return <button className="btn mt-2 w-full text-xs" onClick={() => { send({ t: 'card' }); set({ modal: 'card', person: { id: mine.id, name: mine.name } }); }}>Show my ID</button>;
}

/** The guards' words, for screen readers: bubbles are only drawn. */
export const GuardSpeech = () => <p role="status" className="sr-only">{useStore((s) => (s.bubbles[GUARD_ID] ?? s.bubbles[GUARD_ID - 1])?.text)}</p>;
