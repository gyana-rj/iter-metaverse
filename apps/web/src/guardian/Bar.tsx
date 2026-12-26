import { COOLDOWN, MAX_TEXT, type Power, cleanText } from '@iter/shared';
import { type FormEvent, useEffect, useState } from 'react';
import { Dialog } from '../hud/Modals.tsx';
import { useSeconds } from '../hud/Hud.tsx';
import { me, send } from '../net.ts';
import { set, useStore } from '../store.ts';
import { answer, byNeed, goTo, powersOn, readyIn, use } from './state.ts';

const BY = { werewolf: 'werewolf', bear: 'bear', watcher: 'the Watcher' } as const;
/** Redraws a few times a second while something counts down. */
function useTicking(on: boolean) {
  const [now, tick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const go = () => tick(performance.now()), t = setInterval(go, 250);
    go();
    return () => clearInterval(t);
  }, [on]);
  return now;
}

function PowerButton({ power, label, hint, run }: { power: Power; label: string; hint?: string; run: () => void }) {
  const left = Math.ceil(readyIn(power) / 1000), touch = useStore((s) => s.touch);
  return (
    <button className="btn relative overflow-hidden !px-2 !py-1.5" disabled={left > 0} aria-label={left ? `${label}, ready in ${left} seconds` : label} onClick={(e) => { run(); e.currentTarget.blur(); /* or Space would press it again */ }}>
      {left > 0 && <span aria-hidden className="absolute inset-x-0 bottom-0 h-1 origin-left bg-marigold" style={{ transform: `scaleX(${1 - (left * 1000) / COOLDOWN[power]})` }} />}
      {hint && !touch && <kbd className="mr-1 text-marigold">{hint}</kbd>}{label}{left > 0 && <span className="ml-1 tabular-nums opacity-80">{left}</span>}
    </button>
  );
}

/** The Guardian's own bar: what is ready, how many were saved, and who needs help. Nobody else has one. */
export function GuardianBar() {
  const look = useStore((s) => !!s.owner?.look), touch = useStore((s) => s.touch), on = useStore(powersOn), powers = useStore((s) => s.powers), woods = useStore((s) => s.woods), danger = useStore((s) => s.danger), players = useStore((s) => s.players);
  useTicking(look);
  if (!look || !powers) return null;
  return (
    <section aria-label="Guardian" className={`glass pointer-events-auto rounded-xl !border-[#ffd76a]/50 p-1.5 text-center text-xs ${touch ? 'max-w-54 short:max-w-88 [&_button]:!py-2' : 'max-w-88'}`}>
      <p className="mb-1 px-1 text-[#ffd76a]">Guardian · {powers.saved} saved</p>
      {!on ? <p className="px-1 pb-0.5">Powers are off during a game</p> : <>
        <div className="flex flex-wrap justify-center gap-1">
          {woods ? <>
            <PowerButton power="strike" label="Strike" hint="Q" run={() => use('strike')} />
            <PowerButton power="light" label="Light" hint="Hold E" run={() => use('light')} />
          </> : <>
            <PowerButton power="say" label="Announce" run={() => set({ modal: 'announce' })} />
            <PowerButton power="fireworks" label="Fireworks" run={() => use('fireworks')} />
            <button className="btn !px-2 !py-1.5" disabled={!powers.momos} onClick={(e) => { use('momos'); e.currentTarget.blur(); }}>{powers.momos ? 'Momos on me' : 'Momos given'}</button>
          </>}
          <PowerButton power="call" label="Call everyone" run={() => use('call')} />
        </div>
        {byNeed(danger).map((d, i) => (
          <div key={d.id} role="status" className="mt-1 flex items-center justify-between gap-2 rounded-lg bg-[#ffd76a]/15 py-0.5 pr-0.5 pl-2 text-left">
            <span><b>{players.find((p) => p.id === d.id)?.name ?? 'Someone'}</b> {d.pinned ? 'is down!' : `· ${BY[d.by]}`} {woods ? `· ${Math.round(Math.hypot(d.x - me.x, d.z - me.z))} m` : '· in The Woods'}</span>
            <PowerButton power="go" label="Go" {...(i === 0 && { hint: 'T' })} run={() => goTo(d.id)} />
          </div>
        ))}
      </>}
    </section>
  );
}

/** The gold message to everyone. */
export function Announcement() {
  const a = useStore((s) => s.announce);
  return a && <p role="alert" className="glass max-w-80 rounded-xl !border-[#ffd76a] px-4 py-2 text-center font-semibold break-words text-[#ffd76a]"><span className="block text-xs font-normal">{a.name}, Guardian</span>{a.text}</p>;
}

export function Invitation() {
  const invite = useStore((s) => s.invite), left = useSeconds(invite?.until ?? 0, !!invite);
  if (!invite) return null;
  return (
    <section aria-label="Invitation" className="glass pointer-events-auto max-w-72 rounded-xl !border-[#ffd76a] p-2 text-center text-sm">
      <p role="status">{invite.name}, the Guardian, calls you {invite.woods ? 'to The Woods' : 'over'}.</p>
      <div className="mt-1.5 flex justify-center gap-2"><button className="btn-main !py-1.5" onClick={() => answer(true)}>Go there</button><button className="btn" onClick={() => answer(false)}>Stay here <span className="tabular-nums opacity-75">{left}</span></button></div>
    </section>
  );
}

export function AnnounceBox() {
  const [text, setText] = useState(''), message = useStore((s) => s.toast), sent = useStore((s) => s.announce);
  const submit = (e: FormEvent) => { e.preventDefault(); if (cleanText(text)) send({ t: 'announce', text }); };
  // Closes once the server has taken it, so a refusal never eats the text.
  useEffect(() => { if (sent && sent.text === cleanText(text)) set({ modal: 'none' }); }, [sent]);
  return (
    <Dialog title="Announce to everyone">
      <form onSubmit={submit} className="flex gap-2"><input autoFocus className="field" aria-label="Announcement" maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} /><button className="btn-main" disabled={!cleanText(text)}>Send</button></form>
      <p className="mt-2 text-sm opacity-80" role="status">{message || 'Everyone online sees it in gold. One a minute.'}</p>
    </Dialog>
  );
}
