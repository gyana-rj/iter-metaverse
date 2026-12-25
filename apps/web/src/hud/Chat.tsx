import { MAX_TEXT } from '@iter/shared';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { send } from '../net.ts';
import { useStore } from '../store.ts';
import { Name } from './People.tsx';
import { usePanel } from './usePanel.ts';

const PEEK_MS = 6000;

export function Chat() {
  const all = useStore((s) => s.chat), muted = useStore((s) => s.muteList), chat = useMemo(() => all.filter((l) => !muted.includes(l.id)), [all, muted]), touch = useStore((s) => s.touch);
  const [pinned, setPinned] = usePanel('chat'), [peek, setPeek] = useState(false), open = pinned || peek;
  const setOpen = (v: boolean) => { setPinned(v); setPeek(false); };
  const field = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const focus = () => {
      // Render at once: the field has to exist before the next key press, or its letters are lost.
      flushSync(() => setOpen(true));
      field.current?.focus();
    };
    window.addEventListener('focus-chat', focus);
    return () => window.removeEventListener('focus-chat', focus);
  }, []);
  // On desktop a new message opens a closed chat for a moment. Phones have no room to spare, and speech bubbles show it anyway.
  const newest = chat.at(-1)?.key;
  useEffect(() => {
    if (touch || newest === undefined) return;
    setPeek(true);
    const t = setTimeout(() => setPeek(false), PEEK_MS);
    return () => clearTimeout(t);
  }, [touch, newest]);
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [chat, open]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const el = field.current!;
    if (el.value.trim()) send({ t: 'chat', text: el.value });
    el.value = '';
    el.blur();
  };
  if (!open)
    return <button className={`glass absolute left-3 z-10 rounded-xl px-3 py-2 text-sm ${touch ? 'top-30' : 'bottom-18 xl:bottom-3'}`} onClick={() => setOpen(true)}>Chat</button>;
  return (
    <section aria-label="Chat" className={`glass absolute left-3 ${touch ? 'z-20 !bg-ink' : 'z-10'} w-72 max-w-[calc(100vw-10.5rem)] rounded-xl p-2 text-sm ${touch ? 'top-30' : 'bottom-18 xl:bottom-3'}`}>
      <button className="flex w-full cursor-pointer justify-between px-1 pb-1" onClick={() => setOpen(false)} aria-expanded><span>Chat</span><span className="text-xs opacity-80">Hide</span></button>
      <ul ref={list} aria-live="polite" className="h-28 short:h-20 space-y-0.5 overflow-y-auto px-1 break-words select-text">
        {!chat.length && <li className="opacity-70">No messages yet. {touch ? 'Say hello.' : 'Press Enter to say hello.'}</li>}
        {chat.map((l) => <li key={l.key}><Name id={l.id} name={l.name} className="text-marigold" /> {l.text}</li>)}
      </ul>
      <form onSubmit={submit} className="mt-1.5"><input ref={field} onFocus={() => setOpen(true)} className="field !py-1.5" maxLength={MAX_TEXT} placeholder="Message" aria-label="Chat message" enterKeyHint="send" autoComplete="off" /></form>
    </section>
  );
}
