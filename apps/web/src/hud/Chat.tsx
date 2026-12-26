import { MAX_TEXT, REACTIONS } from '@iter/shared';
import { type FormEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { doCamp, send } from '../net.ts';
import { useStore } from '../store.ts';
import { middle, shift, useVisibleHeight } from './keyboard.ts';
import { Name } from './People.tsx';
import { usePanel } from './usePanel.ts';

const PEEK_MS = 6000;

/** One tap shows a small picture over your head to everyone in the woods. */
export const QuickReactions = () => REACTIONS.map((r, n) => <button key={r.name} type="button" aria-label={r.name} title={r.name} className="btn !px-2 !py-1 text-base leading-none" onClick={() => doCamp('react', n)}>{r.icon}</button>);

export function Chat() {
  const all = useStore((s) => s.chat), muted = useStore((s) => s.muteList), touch = useStore((s) => s.touch), atCamp = useStore((s) => s.atCamp);
  const heard = useMemo(() => all.filter((l) => !muted.includes(l.id)), [all, muted]);
  // Round the fire the camp's own tab comes first. Away from it there is only one.
  const [wants, setWants] = useState(true), camp = atCamp && wants, chat = useMemo(() => heard.filter((l) => l.camp === camp), [heard, camp]);
  const [pinned, setPinned] = usePanel('chat'), [peek, setPeek] = useState(false), open = pinned || peek;
  const setOpen = (v: boolean) => { setPinned(v); setPeek(false); };
  const field = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null), panel = useRef<HTMLElement>(null);
  const [typing, setTyping] = useState(false), visible = useVisibleHeight(), keyboard = touch && typing && visible < window.innerHeight - 80;
  useEffect(() => {
    const focus = () => {
      // Render at once: the field has to exist before the next key press, or its letters are lost.
      flushSync(() => setOpen(true));
      field.current?.focus();
    };
    window.addEventListener('focus-chat', focus);
    return () => window.removeEventListener('focus-chat', focus);
  }, []);
  useEffect(() => {
    setWants(true);
    if (atCamp && !touch) setPeek(true); // open while you are here, without remembering it for later
    return () => setPeek(false);
  }, [atCamp, touch]);
  // On desktop a new message opens a closed chat for a moment. Phones have no room to spare, and speech bubbles show it anyway.
  const newest = heard.at(-1)?.key, [read, setRead] = useState<Record<string, number>>({}), other = heard.findLast((l) => l.camp !== camp)?.key ?? 0, unread = other > (read[String(!camp)] ?? 0);
  useEffect(() => { if (open) setRead((r) => ({ ...r, [String(camp)]: chat.at(-1)?.key ?? 0 })); }, [open, camp, chat]);
  useEffect(() => {
    if (touch || atCamp || newest === undefined) return;
    setPeek(true);
    const t = setTimeout(() => setPeek(false), PEEK_MS);
    return () => clearTimeout(t);
  }, [touch, newest]);
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [chat, open, keyboard]);
  useLayoutEffect(() => {
    if (!keyboard || !open) return;
    Object.assign(shift, middle(window.innerWidth, window.innerHeight, visible, panel.current!.getBoundingClientRect()));
    return () => void Object.assign(shift, { x: 0, y: 0 });
  }, [keyboard, open, visible, chat]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const el = field.current!;
    if (el.value.trim()) send({ t: 'chat', text: el.value, camp });
    el.value = '';
    el.blur();
  };
  if (!open)
    return <button className={`glass absolute left-3 z-10 rounded-xl px-3 py-2 text-sm ${touch ? 'top-33' : 'bottom-18 xl:bottom-3'}`} onClick={() => setOpen(true)}>Chat</button>;
  const tab = (on: boolean, label: string) => <button type="button" role="tab" aria-selected={camp === on} className={`rounded-lg px-2 py-0.5 ${camp === on ? 'bg-marigold font-semibold text-ink' : 'bg-stone/10'}`} onClick={() => setWants(on)}>{label}{camp !== on && unread && <span aria-label="new messages" className="ml-1 inline-block size-1.5 rounded-full bg-marigold align-middle" />}</button>;
  return (
    <section ref={panel} aria-label="Chat" className={`glass absolute left-3 rounded-xl p-2 text-sm ${touch ? 'z-20 !bg-ink' : 'z-10 bottom-18 xl:bottom-3'} ${keyboard ? 'top-1 w-[calc(100vw-1.5rem)] short:w-[56vw]' : `w-72 max-w-[calc(100vw-10.5rem)] ${touch ? 'top-33 short:top-3' : ''}`}`}>
      <div className="flex w-full items-center gap-1 px-1 pb-1">
        {atCamp ? <div role="tablist" className="flex gap-1">{tab(true, 'Camp')}{tab(false, 'Everyone')}</div> : <span>Chat</span>}
        <button type="button" className="ml-auto cursor-pointer px-1 text-xs opacity-80" onClick={() => setOpen(false)} aria-expanded>Hide</button>
      </div>
      <ul ref={list} aria-live="polite" className={`space-y-0.5 overflow-y-auto px-1 break-words select-text ${keyboard ? 'text-xs' : 'h-28 short:h-20'}`}>
        {!chat.length && <li className="opacity-70">{camp ? 'Only people at the camp see this.' : 'No messages yet.'} {touch ? 'Say hello.' : 'Press Enter to say hello.'}</li>}
        {/* Over a keyboard there is room for the last three, two lines each. */}
        {(keyboard ? chat.slice(-3) : chat).map((l) => <li key={l.key} className={keyboard ? 'line-clamp-2' : ''}><Name id={l.id} name={l.name} guardian={l.guardian} className="text-marigold" /> {l.text}</li>)}
      </ul>
      {atCamp && !keyboard && <div role="group" aria-label="Reactions" className="mt-1.5 flex gap-1 px-1"><QuickReactions /></div>}
      <form onSubmit={submit} className={keyboard ? 'mt-1' : 'mt-1.5'}><input ref={field} onFocus={() => { setOpen(true); setTyping(true); }} onBlur={() => setTyping(false)} className="field !py-1.5" maxLength={MAX_TEXT} placeholder={camp ? 'Message to the camp' : 'Message'} aria-label="Chat message" enterKeyHint="send" autoComplete="off" /></form>
    </section>
  );
}
