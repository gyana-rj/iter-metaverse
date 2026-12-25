import type { ADMIN_ACTS } from '@iter/shared';
import { type FormEvent } from 'react';
import { adminLogin, send } from '../net.ts';
import { get, set, useStore } from '../store.ts';
import { Dialog } from './Modals.tsx';

/** A name you can tap to mute, report or (as an admin) moderate. */
export function Name({ id, name, className = '' }: { id: number; name: string; className?: string }) {
  const me = useStore((s) => s.myId === id);
  if (me) return <b className={className}>{name}</b>;
  return <button type="button" className={`cursor-pointer font-semibold hover:underline ${className}`} onClick={() => set({ modal: 'person', person: { id, name } })}>{name}</button>;
}

const Message = () => <p role="status" className="mt-2 min-h-5 text-sm text-marigold">{useStore((s) => s.toast)}</p>;

export function People() {
  const players = useStore((s) => s.players), myId = useStore((s) => s.myId), muted = useStore((s) => s.muteList), reports = useStore((s) => s.reports);
  const login = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const field = e.currentTarget.elements.namedItem('key') as HTMLInputElement;
    if (field.value) adminLogin(field.value);
    field.value = '';
  };
  return (
    <Dialog title={`${players.length} online`}>
      <ul className="max-h-72 short:max-h-40 space-y-1 overflow-y-auto text-sm">
        {players.map((p) => (
          <li key={p.id}>
            <button className="btn flex w-full items-baseline justify-between gap-3 !py-2.5 text-left" disabled={p.id === myId} onClick={() => set({ modal: 'person', person: { id: p.id, name: p.name } })}>
              <span className="truncate font-semibold">{p.name}{p.id === myId && ' (you)'}</span><span className="text-xs whitespace-nowrap opacity-75">{muted.includes(p.id) ? 'Muted by you' : p.hostel}</span>
            </button>
          </li>
        ))}
      </ul>
      {reports === null ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer py-1 opacity-80">Admin</summary>
          <form onSubmit={login} className="mt-1 flex gap-2"><input name="key" type="password" className="field" aria-label="Admin key" autoComplete="off" maxLength={200} /><button className="btn">Log in</button></form>
        </details>
      ) : (
        <section className="mt-3 text-sm">
          <h3 className="font-semibold">Reports ({reports.length})</h3>
          {!reports.length && <p className="opacity-75">None yet.</p>}
          <ul className="mt-1 max-h-72 space-y-2 overflow-y-auto">
            {reports.map((r) => (
              <li key={r.id} className="rounded-lg bg-stone/10 p-2">
                <p><Name id={r.playerId} name={r.name} className="text-marigold" /> reported by {r.by}, {new Date(r.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{r.room !== 'campus' && `, room ${r.room}`}{r.note && <b className="block">{r.note}</b>}</p>
                <details><summary className="cursor-pointer py-1 text-xs opacity-80">Chat before the report ({r.chat.length})</summary>
                  <ul className="text-xs break-words select-text">{r.chat.map((l, i) => <li key={i}><b>{l.name}</b> {l.text}</li>)}</ul>
                </details>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Message />
    </Dialog>
  );
}

const ADMIN: [Exclude<(typeof ADMIN_ACTS)[number], 'delete'>, string][] = [['mute', 'Mute for everyone'], ['unmute', 'Let them chat again'], ['kick', 'Remove from campus'], ['ban', 'Ban for 24 hours']];

export function Person() {
  const person = useStore((s) => s.person), muted = useStore((s) => s.muteList), admin = useStore((s) => s.reports !== null), here = useStore((s) => s.players.some((p) => p.id === s.person?.id));
  const volume = useStore((s) => (s.voice.on && s.person && s.camp.voice?.includes(s.person.id) ? s.volumes[s.person.id] ?? 1 : null));
  if (!person) return null;
  const { id, name } = person, mine = muted.includes(id);
  return (
    <Dialog title={name}>
      {!here && <p className="mb-2 text-sm opacity-75">Has left the campus.</p>}
      <div className="grid gap-2 text-sm">
        {volume !== null && !mine && <label className="flex items-center gap-3 py-1">Volume<input type="range" min={0} max={2} step={0.1} value={volume} className="grow accent-marigold" onChange={(e) => set({ volumes: { ...get().volumes, [id]: Number(e.target.value) } })} /></label>}
        {here && <button className="btn !py-2.5" onClick={() => send({ t: 'mute', id, on: !mine })}>{mine ? 'Unmute' : 'Mute for me'}</button>}
        <button className="btn !py-2.5" onClick={() => send({ t: 'report', id })}>Report to the admins</button>
      </div>
      <p className="mt-2 text-xs opacity-75">They are not told. A report includes the last chat lines.</p>
      {admin && <div className="mt-4 grid grid-cols-2 gap-2 text-sm">{ADMIN.map(([act, text]) => <button key={act} className="btn !py-2.5" onClick={() => send({ t: 'admin', act, id })}>{text}</button>)}</div>}
      <Message />
    </Dialog>
  );
}
