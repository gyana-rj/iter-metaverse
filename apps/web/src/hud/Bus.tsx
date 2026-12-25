import { BUSES, BUS_SEATS, BUS_STOP, BUS_TIMES, type BusNo, SEAT_ROWS, atWindow, boarding, busAt, clockText, istDay, istMinute, studentSeats } from '@iter/shared';
import { useEffect, useState } from 'react';
import { campusNow } from '../clock.ts';
import { doorHere } from '../bus/ride.ts';
import { send } from '../net.ts';
import { set, useStore } from '../store.ts';
import { Dialog } from './Modals.tsx';

/** From 6:40 PM until the last bus goes. */
export function BusNotice() {
  const aboard = useStore((s) => s.seats.some(([id]) => id === s.myId)), touch = useStore((s) => s.touch), [bus, setBus] = useState<BusNo>(), [day, setDay] = useState(0), [last, setLast] = useState(false), [closed, close] = useState('');
  useEffect(() => {
    const look = () => { const now = campusNow(); if (now !== undefined) { const b = boarding(now); setBus(b); setDay(istDay(now)); setLast(b !== undefined && BUS_TIMES.leave[b] - istMinute(now) <= 2); } };
    look();
    const t = setInterval(look, 1000);
    return () => clearInterval(t);
  }, []);
  if (bus === undefined || aboard || closed === `${day} ${bus}`) return null;
  return (
    <div role="status" className={`glass pointer-events-auto flex items-center gap-2 rounded-xl py-1.5 pr-1.5 pl-3 text-sm short:text-xs ${touch ? 'max-w-52 flex-wrap short:max-w-none short:flex-nowrap' : ''}`}>
      <span>{last && 'Last call! '}College bus leaves at {clockText(busAt(day, BUS_TIMES.leave[bus])).time.replace(' IST', '')}</span>
      <button className="btn-main !px-2.5 !py-1 whitespace-nowrap" onClick={() => send({ t: 'teleport', zoneId: BUS_STOP })}>Go to bus</button>
      <button className="btn !px-2 !py-1" aria-label="Hide the bus notice" onClick={() => close(`${day} ${bus}`)}>×</button>
    </div>
  );
}

/** Pick a seat, seen from above with the front at the top. */
export function BusSeats() {
  const seats = useStore((s) => s.seats), myId = useStore((s) => s.myId), players = useStore((s) => s.players), message = useStore((s) => s.toast);
  const mine = seats.find(([id]) => id === myId), [bus] = useState<BusNo>(() => mine?.[1] ?? doorHere() ?? 0), [was] = useState(mine?.[2]), students = studentSeats(istDay(campusNow() ?? 0), bus);
  useEffect(() => { if (mine && mine[2] !== was) set({ modal: 'none' }); }, [mine, was]);
  return (
    <Dialog title={`Bus ${BUSES[bus]! + 1}: choose a seat`}>
      <p className="mb-2 text-center text-xs opacity-75">Front</p>
      <div className="mx-auto grid w-max grid-cols-[repeat(2,3.75rem)_1.25rem_repeat(2,3.75rem)] gap-1.5 short:gap-1">
        {Array.from({ length: BUS_SEATS }, (_, i) => {
          const n = (SEAT_ROWS - 1 - Math.floor(i / 4)) * 4 + (i % 4), who = seats.find(([, b, s]) => b === bus && s === n)?.[0], taken = who !== undefined || students.includes(n), name = who === myId ? 'You' : who !== undefined ? players.find((p) => p.id === who)?.name ?? 'Taken' : taken ? 'Taken' : atWindow(n) ? 'Window' : 'Aisle';
          return <button key={n} disabled={taken} className={`${taken ? 'btn opacity-50' : atWindow(n) ? 'btn-main' : 'btn'} h-9 truncate !px-0.5 !py-0 text-xs short:h-7 ${i % 4 === 2 ? 'col-start-4' : ''}`} aria-label={`Row ${Math.floor(i / 4) + 1}, ${n % 4 < 2 ? 'left' : 'right'} ${atWindow(n) ? 'window' : 'aisle'}: ${taken ? name : 'free'}`} onClick={() => send({ t: 'bus', act: 'sit', bus, seat: n })}>{name}</button>;
        })}
      </div>
      <p role="status" className="min-h-5 pt-2 text-sm text-marigold">{message}</p>
      <p className="text-xs opacity-75">You ride to the edge of the map and come back to the Main Gate. Get off whenever the bus stands still.</p>
    </Dialog>
  );
}
