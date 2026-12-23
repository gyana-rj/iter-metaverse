import { MAX_TEXT } from '@iter/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { send } from '../net.ts';
import { useStore } from '../store.ts';

export function Chat() {
  const chat = useStore((s) => s.chat), touch = useStore((s) => s.touch);
  const [open, setOpen] = useState(!touch);
  const field = useRef<HTMLInputElement>(null), list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const focus = () => {
      setOpen(true);
      requestAnimationFrame(() => field.current?.focus());
    };
    window.addEventListener('focus-chat', focus);
    return () => window.removeEventListener('focus-chat', focus);
  }, []);
  useEffect(() => { list.current?.scrollTo(0, list.current.scrollHeight); }, [chat, open]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const el = field.current!;
    if (el.value.trim()) send({ t: 'chat', text: el.value });
    el.value = '';
    el.blur();
  };
  if (!open)
    return <button className={`glass absolute left-3 z-10 rounded-xl px-3 py-2 text-sm ${touch ? 'top-30' : 'bottom-3'}`} onClick={() => setOpen(true)}>Chat</button>;
  return (
    <section aria-label="Chat" className={`glass absolute left-3 ${touch ? 'z-20 !bg-ink' : 'z-10'} w-72 max-w-[calc(100vw-10.5rem)] rounded-xl p-2 text-sm ${touch ? 'top-30' : 'bottom-3'}`}>
      <button className="flex w-full cursor-pointer justify-between px-1 pb-1" onClick={() => setOpen(false)} aria-expanded><span>Chat</span><span className="text-xs opacity-80">Hide</span></button>
      <ul ref={list} aria-live="polite" className="h-28 short:h-20 space-y-0.5 overflow-y-auto px-1 break-words select-text">
        {!chat.length && <li className="opacity-70">No messages yet. {touch ? 'Say hello.' : 'Press Enter to say hello.'}</li>}
        {chat.map((l) => <li key={l.key}><b className="text-marigold">{l.name}</b> {l.text}</li>)}
      </ul>
      <form onSubmit={submit} className="mt-1.5"><input ref={field} className="field !py-1.5" maxLength={MAX_TEXT} placeholder="Message" aria-label="Chat message" enterKeyHint="send" autoComplete="off" /></form>
    </section>
  );
}
