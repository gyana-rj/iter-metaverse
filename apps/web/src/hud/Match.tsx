import { TEAMS } from '@iter/shared';
import { useEffect, useRef } from 'react';
import { charge, chargePower } from '../input.ts';
import { useStore } from '../store.ts';
import { useSeconds } from './Hud.tsx';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function Scoreboard() {
  const f = useStore((s) => s.futsal), myId = useStore((s) => s.myId), near = useStore((s) => s.nearMatch);
  const ticking = f.phase !== 'goal' && f.slots.length > 0, left = useSeconds(f.endsAt, ticking);
  const mine = f.slots.find((s) => s.id === myId)?.team;
  if (!near || !f.slots.length) return null;
  const [a, b] = f.score, winner = a === b ? 'Draw' : `${TEAMS[a > b ? 0 : 1].name} win`;
  const line = {
    warmup: 'Get ready', countdown: `Kick-off in ${left}`, playing: clock(left), golden: `Golden goal ${clock(left)}`,
    goal: clock(Math.ceil(f.remainMs / 1000)), result: `${winner}. Rematch in ${left}`,
  }[f.phase];
  return (
    <div className="glass rounded-xl px-3 py-1.5 text-center whitespace-nowrap" role="status" aria-label={`Futsal: ${TEAMS[0].name} ${a}, ${TEAMS[1].name} ${b}`}>
      <p className="flex items-center justify-center gap-2 text-xl font-semibold tabular-nums">
        <span className="size-3 rounded-full" style={{ background: TEAMS[0].color }} />{a}<span className="opacity-60">:</span>{b}<span className="size-3 rounded-full" style={{ background: TEAMS[1].color }} />
      </p>
      <p className="text-xs tabular-nums">{line}</p>
      {mine !== undefined && <p className="text-xs" style={{ color: TEAMS[mine].color }}>You are {TEAMS[mine].name}</p>}
    </div>
  );
}

export function Banner() {
  const b = useStore((s) => s.banner), touch = useStore((s) => s.touch);
  if (!b) return null;
  // Results use the same spot, so the banner gives way to them.
  return <p role="status" className={`[.hud:has([data-results])_&]:hidden pointer-events-none absolute inset-x-2 z-20 text-center font-bold break-words drop-shadow-lg ${touch ? 'top-63 text-2xl short:top-22' : 'top-1/3 text-6xl'}`} style={{ color: b.color, WebkitTextStroke: '1px #14213a' }}>{b.text}</p>;
}

/** Fills while the kick is held. Drawn outside React because it changes every frame. */
export function PowerBar() {
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      outer.current!.style.visibility = charge.at ? 'visible' : 'hidden';
      inner.current!.style.width = `${chargePower() * 100}%`;
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, []);
  return <div ref={outer} className="glass h-3 w-24 overflow-hidden rounded-full" aria-hidden><div ref={inner} className="h-full bg-marigold" /></div>;
}
