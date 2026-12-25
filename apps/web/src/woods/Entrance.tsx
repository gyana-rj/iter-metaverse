import { BACK_GATE, OPEN_LEAF, WOODS_GATE, fromBackGate, inWoods } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { me } from '../net.ts';
import { get, set, toast, useStore } from '../store.ts';
import { ModelBoundary } from '../world/HeroGate.tsx';

const Woods = lazy(() => import('./Woods.tsx'));
const LOAD_AT = 45;

/** Fetches The Woods when someone comes near the Back Gate, and not before. */
export function WoodsPlace() {
  const woods = useStore((s) => s.woods), [near, setNear] = useState(false);
  useFrame(() => { if (!near && (get().woods || Math.hypot(me.x - BACK_GATE.x, me.z - BACK_GATE.z) < LOAD_AT)) setNear(true); });
  // If even the code cannot be fetched, the fog must still lift, so that fast travel can be reached.
  return near && <ModelBoundary fallback={woods && <Lost />}><Suspense fallback={null}><Woods /></Suspense></ModelBoundary>;
}
function Lost() {
  useEffect(() => { set({ woodsReady: true }); toast('The Woods could not be loaded. Use Leave the woods to go back to campus.', 7000); }, []);
  return null;
}

const LIFT = 0.9; // seconds for the fog to clear after arriving
/** Fog that closes in as you walk through the gate and clears once the other side is ready. */
export function FogFade() {
  const ref = useRef<HTMLDivElement>(null), evening = useStore((s) => s.evening), touch = useStore((s) => s.touch);
  useEffect(() => {
    let frame = 0, last = performance.now(), hold = 0, was = get().woods, told = false;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const { woods, woodsReady, status } = get(), dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (woods !== was) { was = woods; hold = 1; }
      if (!woods || woodsReady) hold = Math.max(0, hold - dt / LIFT);
      if (woods && hold === 0 && !told) {
        told = true;
        if (!touch) toast('Press F to turn your lantern on or off', 5000);
      }
      const { out, along } = fromBackGate(me.x, me.z), gap = inWoods(me.x) ? me.x - WOODS_GATE.x - 0.3 : Math.abs(along - OPEN_LEAF.s) < 1.9 ? Math.abs(out) - 0.8 : 9;
      const el = ref.current!, shown = status === 'online' ? Math.max(hold, 1 - Math.max(0, gap) / 2.4) : 0;
      el.style.opacity = String(Math.min(1, shown * 1.15));
      el.style.visibility = shown > 0 ? 'visible' : 'hidden';
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [touch]);
  return <div ref={ref} aria-hidden className="pointer-events-none absolute inset-0" style={{ background: evening ? '#0b1010' : '#c3c9c5', visibility: 'hidden' }} />;
}
