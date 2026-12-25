import { useEffect, useState } from 'react';
import { guideStep } from '../guideStep.ts';
import { inMatch } from '../input.ts';
import { me } from '../net.ts';
import { get, set, useStore } from '../store.ts';

const KEY = 'iter-guide', STRETCH_AFTER = 90 * 60_000;
export const guideSeen = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };

function goTo(step: number) {
  if (step < 4) return set({ guide: step });
  try { localStorage.setItem(KEY, 'done'); } catch { /* it will show again next time */ }
  set({ guide: null });
}

/** Four steps on the first visit. The arrow over your head (Pointer.tsx) reads the same `guide` number. */
export function Guide() {
  const step = useStore((s) => s.guide), shown = useStore(guideStep) !== null, touch = useStore((s) => s.touch), online = useStore((s) => s.status === 'online');
  useEffect(() => {
    if (step === null || !online) return;
    let from = { x: me.x, z: me.z };
    const done = [() => Math.hypot(me.x - from.x, me.z - from.z) > 4, () => me.cleared, inMatch, () => get().riding][step]!;
    const t = setInterval(() => {
      // Distance covered while it is hidden is not the walk this step asks for.
      if (step === 0 && guideStep(get()) === null) from = { x: me.x, z: me.z };
      else if (done()) goTo(step + 1);
    }, 300);
    return () => clearInterval(t);
  }, [step, online]);
  if (step === null || !shown) return null;
  const text = [
    touch ? 'Push the stick to walk. Drag the screen to look around.' : 'Walk with W A S D. Drag to look around.',
    `Walk up to the guards at the Main Gate and ${touch ? 'tap' : 'press E for'} Show ID or gate pass. They ask once a day.`,
    'Follow the arrow to the futsal court and join the match. Fast travel gets you there too.',
    'Follow the arrow to a scooter and ride it.',
  ][step];
  // Sideways phones: a strip left of the middle, so it can cover neither the player nor the arrow, even in a jump.
  return (
    <section aria-label="Getting started" className={`glass pointer-events-auto rounded-xl px-3 py-2 text-xs ${touch ? 'w-40 short:absolute short:top-0 short:right-[calc(50%+2.25rem)] short:w-[min(12rem,calc(50vw-11.5rem))]' : 'w-72 sm:text-sm'}`}>
      <p role="status"><b className="text-marigold">{step + 1} of 4</b> {text}</p>
      <p className="mt-1.5 flex flex-wrap gap-1.5"><button className="btn !px-2 !py-1" onClick={() => goTo(step + 1)}>{step < 3 ? 'Next' : 'Done'}</button>{step < 3 && <button className="btn !px-2 !py-1" onClick={() => goTo(4)}>Skip guide</button>}</p>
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
