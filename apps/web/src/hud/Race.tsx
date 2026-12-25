import { COURSE, COURSE_NAME } from '@iter/shared';
import { useEffect, useRef } from 'react';
import { lapGap, lapTime } from '../laps.ts';
import { useStore } from '../store.ts';
import { useSeconds } from './Hud.tsx';

export function LapTimer() {
  const lap = useStore((s) => s.lap), out = useRef<HTMLParagraphElement>(null);
  const startedAt = lap?.startedAt;
  useEffect(() => {
    if (startedAt === undefined) return;
    let frame = 0;
    const draw = () => {
      out.current!.textContent = lapTime(performance.now() - startedAt);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [startedAt]);
  if (!lap) return null;
  return (
    <div className="glass rounded-xl px-3 py-1.5 text-center whitespace-nowrap" aria-label="Lap timer">
      <p ref={out} className="text-xl font-semibold tabular-nums" />
      <p className="text-xs tabular-nums">Gate {lap.next + 1} of {COURSE.length}{lap.gap !== null && <b className={`ml-2 ${lap.gap <= 0 ? 'text-green-400' : 'text-orange-300'}`}>{lapGap(lap.gap)}</b>}</p>
    </div>
  );
}

/** Lobby and live order. Shown to riders, and to anyone near the start while a lobby is open. */
export function RaceBoard() {
  const race = useStore((s) => s.race), myId = useStore((s) => s.myId), near = useStore((s) => s.atStart), touch = useStore((s) => s.touch);
  const left = useSeconds(race.endsAt, race.phase !== 'idle');
  const mine = race.racers.findIndex((r) => r.id === myId);
  if (mine < 0 && !(near && race.phase === 'lobby')) return null;
  if (race.phase !== 'lobby' && race.phase !== 'running') return null;
  if (race.phase === 'lobby')
    return (
      <div className="glass rounded-xl px-3 py-1.5 text-center text-xs" role="status">
        <p className="text-sm font-semibold">Race starts in {left}s</p>
        <p>{race.racers.length} of 8 riders. Stay on the line.</p>
      </div>
    );
  // Phones show just your place; there is no room for the whole field.
  if (touch) return <p className="glass rounded-xl px-3 py-1 text-sm font-semibold">Place {mine + 1} of {race.racers.length}</p>;
  return (
    <ol className="glass w-44 rounded-xl px-3 py-1.5 text-xs">
      {race.racers.map((r, i) => <li key={r.id} className={`flex justify-between gap-2 ${r.id === myId ? 'font-semibold text-marigold' : ''}`}><span className="truncate">{i + 1}. {r.name}</span><span className="tabular-nums">{r.ms ? lapTime(r.ms) : `${r.next}/${COURSE.length}`}</span></li>)}
    </ol>
  );
}

/** Countdown and podium, for the people in the race. */
export function RaceOverlay() {
  const race = useStore((s) => s.race), myId = useStore((s) => s.myId);
  const left = useSeconds(race.endsAt, race.phase === 'countdown');
  if (!race.racers.some((r) => r.id === myId)) return null;
  if (race.phase === 'countdown') return <BigNumber left={left} />;
  if (race.phase !== 'podium') return null;
  return <Results title={COURSE_NAME} empty="Nobody finished." rows={race.racers.map((r) => ({ id: r.id, name: r.name, value: r.ms ? lapTime(r.ms) : 'Did not finish' }))} />;
}

export function BigNumber({ left }: { left: number }) {
  return <div className="pointer-events-none absolute inset-x-0 top-1/4 z-10 text-center text-7xl font-bold text-stone drop-shadow-lg" role="status">{left || 'Go'}</div>;
}

export function Results({ title, empty, rows }: { title: string; empty: string; rows: { id: number; name: string; value: string | number }[] }) {
  const myId = useStore((s) => s.myId), touch = useStore((s) => s.touch);
  // Phones: small, and in the top left corner, so eight rows still leave the player and the stick clear.
  return (
    <div data-results className={`glass pointer-events-none absolute z-20 rounded-2xl ${touch ? '!bg-ink top-30 left-3 w-48 p-2 text-xs short:top-3 short:w-[min(18rem,calc(50vw-3rem))]' : 'top-1/4 left-1/2 w-72 -translate-x-1/2 p-5'}`} role="status">
      <h2 className={`text-center font-semibold ${touch ? 'text-sm' : 'text-xl'}`}>{title}</h2>
      {!rows.length && <p className={touch ? 'text-center' : 'mt-3 text-center text-sm'}>{empty}</p>}
      <ol className={touch ? 'mt-1' : 'mt-3 space-y-1'}>
        {rows.map((s, i) => (
          <li key={s.id} className={`flex justify-between gap-2 rounded-lg ${touch ? 'px-2 py-0.5' : 'px-3 py-1.5'} ${i === 0 ? 'bg-marigold font-semibold text-ink' : 'bg-stone/10'}`}>
            <span className="truncate">{i + 1}. {s.name}{s.id === myId && ' (you)'}</span><span className="whitespace-nowrap tabular-nums">{s.value}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
