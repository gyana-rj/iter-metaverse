import { inWoods } from '@iter/shared';
import { useEffect, useState } from 'react';
import { lapTime } from '../laps.ts';
import { choose, me, send } from '../net.ts';
import { set, useStore } from '../store.ts';
import { Dialog } from './Modals.tsx';

/** Asked once, before anyone goes in. Settings can change it later. */
export function GateBox() {
  const courage = useStore((s) => s.courage), pick = (c: 'scary' | 'calm') => { choose(c); set({ modal: 'none' }); };
  return (
    <Dialog title="The Woods">
      <p>The Woods: scary sounds and sudden moments. Headphones recommended.</p>
      <p className="mt-2 text-sm opacity-80">Calm mode is the same forest with quiet sounds, no creature and no sudden events. You can change this in Settings.</p>
      <div className="mt-4 grid gap-2">
        <button className="btn-main" aria-pressed={courage === 'scary'} onClick={() => pick('scary')}>Enter</button>
        <button className="btn !py-2.5" aria-pressed={courage === 'calm'} onClick={() => pick('calm')}>Enter in calm mode</button>
        <button className="btn !py-2.5" onClick={() => { if (inWoods(me.x)) send({ t: 'teleport', zoneId: 'back-gate' }); set({ modal: 'none' }); }}>Stay on campus</button>
      </div>
    </Dialog>
  );
}

/** Light the Way: how many burn, for how long, and the bar while you stand at one. */
export function LightStatus() {
  const light = useStore((s) => s.light), lighting = useStore((s) => s.lighting), woods = useStore((s) => s.woods), atCamp = useStore((s) => s.atCamp), [now, setNow] = useState(0);
  const idle = useStore((s) => !!s.owner?.look && !s.lighting && !s.light.lanterns.some((l) => l.lit)); // the Guardian has come for something else
  const shown = woods && light.lanterns.length > 0 && !atCamp && !idle;
  useEffect(() => {
    if (!shown) return;
    const tick = () => setNow(performance.now()), t = setInterval(tick, lighting ? 60 : 500);
    tick();
    return () => clearInterval(t);
  }, [shown, lighting]);
  if (!shown) return null;
  const lit = light.lanterns.filter((l) => l.lit).length, ms = light.done ? light.ms : light.ms + Math.max(0, now - light.heard);
  return (
    <div className="glass max-w-60 rounded-xl px-3 py-1.5 text-center text-xs">
      <p role="status">{light.done ? 'The way is lit. Follow the lights home.' : `Light the Way: ${lit} of 5 lanterns`}</p>
      <p className="tabular-nums opacity-80">{lapTime(ms)}</p>
      {lighting
        ? <div role="progressbar" aria-label="Lighting the lantern" className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone/15"><div className="h-full bg-marigold" style={{ width: `${Math.min(100, Math.max(0, 100 - ((lighting.to - now) / 4000) * 100))}%` }} /></div>
        : !light.done && lit === 0 && <p className="opacity-80">Find an old lantern and stand still beside it.</p>}
    </div>
  );
}
