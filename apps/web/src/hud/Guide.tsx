import { useEffect, useState } from 'react';
import { inMatch } from '../input.ts';
import { me } from '../net.ts';
import { get, set, useStore } from '../store.ts';

const KEY = 'iter-guide', STRETCH_AFTER = 90 * 60_000;
export const guideSeen = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };

function goTo(step: number) {
  if (step < 3) return set({ guide: step });
  try { localStorage.setItem(KEY, 'done'); } catch { /* it will show again next time */ }
  set({ guide: null });
}

/** Three steps on the first visit. The arrow over your head (Pointer.tsx) reads the same `guide` number. */
export function Guide() {
  const step = useStore((s) => s.guide), touch = useStore((s) => s.touch), online = useStore((s) => s.status === 'online');
  useEffect(() => {
    if (step === null || !online) return;
    const from = { x: me.x, z: me.z };
    const done = [() => Math.hypot(me.x - from.x, me.z - from.z) > 4, inMatch, () => get().riding][step]!;
    const t = setInterval(() => { if (done()) goTo(step + 1); }, 300);
    return () => clearInterval(t);
  }, [step, online]);
  if (step === null) return null;
  const text = [
    touch ? 'Push the stick to walk. Drag the screen to look around.' : 'Walk with W A S D. Drag to look around.',
    'Follow the arrow to the futsal court and join the match. Fast travel gets you there too.',
    'Follow the arrow to a scooter and ride it.',
  ][step];
  return (
    <section aria-label="Getting started" className="glass pointer-events-auto w-48 rounded-xl px-3 py-2 text-xs short:w-72 sm:w-72 sm:text-sm">
      <p role="status"><b className="text-marigold">{step + 1} of 3</b> {text}</p>
      <p className="mt-1.5 flex gap-1.5"><button className="btn !px-2 !py-1" onClick={() => goTo(step + 1)}>{step < 2 ? 'Next' : 'Done'}</button>{step < 2 && <button className="btn !px-2 !py-1" onClick={() => goTo(3)}>Skip guide</button>}</p>
    </section>
  );
}

/** Once per session, and never again after it is closed. */
export function Stretch() {
  const [due, setDue] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDue(true), STRETCH_AFTER);
    return () => clearTimeout(t);
  }, []);
  if (!due) return null;
  return <p role="status" className="glass pointer-events-auto flex w-48 items-center gap-2 rounded-xl px-3 py-2 text-sm short:w-auto sm:w-auto">You've been here a while, stretch? <button className="btn !px-2 !py-1 text-xs" onClick={() => setDue(false)}>OK</button></p>;
}
