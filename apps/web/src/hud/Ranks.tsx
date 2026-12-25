import { COSMETICS, itemOf, LEAGUE_TOP, SLOTS, levelStart, PRETEND, type Look, type Slot } from '@iter/shared';
import { type ReactNode, useState } from 'react';
import { lapTime } from '../laps.ts';
import { send } from '../net.ts';
import { set, useStore } from '../store.ts';
import { Dialog } from './Modals.tsx';

const TABS = ['Fastest laps', 'Top scorers', 'Hostels', 'Light the Way', 'You'] as const;
const SLOT_NAMES: Record<Slot, string> = { pattern: 'Hoodie', cap: 'Cap', scooter: 'Scooter', celebration: 'Goal celebration', name: 'Name colour', lantern: 'Lantern', clip: 'Hair', shades: 'Glasses', bindi: 'Bindi' };

function Rows({ rows, empty }: { rows: { key: string; name: string; sub?: string; value: string }[]; empty: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm opacity-80">{empty}</p>;
  return (
    <ol className="space-y-1 text-sm">
      {rows.map((r, i) => (
        <li key={r.key} className={`flex items-baseline gap-2 rounded-lg px-3 py-1.5 ${i ? 'bg-stone/10' : 'bg-marigold font-semibold text-ink'}`}>
          <span className="w-5 tabular-nums">{i + 1}</span><span className="min-w-0 flex-1 truncate">{r.name}{r.sub && <span className="ml-2 text-xs opacity-75">{r.sub}</span>}</span><span className="tabular-nums">{r.value}</span>
        </li>
      ))}
    </ol>
  );
}

function You() {
  const p = useStore((s) => s.progress), look = useStore((s) => s.players.find((q) => q.id === s.myId)?.look), { coins, own } = useStore((s) => s.wallet);
  if (!p || !look) return <p className="py-6 text-center text-sm opacity-80">Progress is not available right now.</p>;
  const from = levelStart(p.level), to = levelStart(p.level + 1);
  const wear = (slot: Slot, id?: string) => {
    const next: Look = { ...look };
    if (id) next[slot] = id;
    else delete next[slot];
    send({ t: 'look', look: next });
  };
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="flex justify-between"><b>Level {p.level}</b><span className="tabular-nums">{p.xp - from} / {to - from} XP</span></p>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-stone/15"><div className="h-full bg-marigold" style={{ width: `${((p.xp - from) / (to - from)) * 100}%` }} /></div>
        <p className="mt-1.5 text-xs opacity-80">Goals {p.goals}, wins {p.wins}, relics {p.relics}{p.hunts > 0 && `, hunts survived ${p.hunts}`}{p.bestLap !== null && `, best lap ${lapTime(p.bestLap)}`}</p>
      </div>
      <div>
        <h3 className="font-semibold">Today's challenges</h3>
        <ul className="mt-1 space-y-1">{p.today.map((c) => <li key={c.text} className="flex justify-between rounded-lg bg-stone/10 px-3 py-1.5"><span>{c.text}</span><span className={`tabular-nums ${c.done >= c.need ? 'font-semibold text-green-400' : ''}`}>{c.done >= c.need ? 'Done' : `${c.done}/${c.need}`}</span></li>)}</ul>
      </div>
      <div>
        <h3 className="flex justify-between font-semibold"><span>My bag</span><span className="tabular-nums">{coins} coins</span></h3>
        <div className="mt-1 flex flex-wrap gap-1.5">{own.filter((i) => itemOf(i).kind === 'keep').map((i) => <button key={i} className="btn !px-2 !py-1 text-xs" onClick={() => { send({ t: 'hold', item: i }); set({ modal: 'none' }); }}>Hold: {itemOf(i).label}</button>)}</div>
        <p className="mt-1 text-xs opacity-80">{PRETEND}</p>
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">Unlocks</h3>
        {SLOTS.map((slot) => (
          <div key={slot} role="group" aria-label={SLOT_NAMES[slot]} className="flex flex-wrap items-center gap-1.5">
            <span className="w-28">{SLOT_NAMES[slot]}</span>
            <button className="btn !px-2 !py-1 text-xs aria-pressed:bg-marigold aria-pressed:text-ink" aria-pressed={!look[slot]} onClick={() => wear(slot)}>Default</button>
            {COSMETICS.filter((c) => c.slot === slot).map((c) => (
              <button key={c.id} className="btn !px-2 !py-1 text-xs aria-pressed:bg-marigold aria-pressed:text-ink" aria-pressed={look[slot] === c.id} disabled={c.level > p.level || (c.buy && !own.some((i) => i === c.id)) || (c.light && !p.lights)} onClick={() => wear(slot, c.id)}>{c.label}{c.light && !p.lights && ' (Light the Way)'}{c.level > p.level && ` (level ${c.level})`}</button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Ranks() {
  const board = useStore((s) => s.board), [tab, setTab] = useState<(typeof TABS)[number]>('Fastest laps');
  const panes: Record<(typeof TABS)[number], ReactNode> = {
    'Fastest laps': <Rows empty="No laps yet. The start line is by the Main Gate." rows={board.laps.map((r, i) => ({ key: `${i}`, name: r.name, sub: r.hostel, value: lapTime(r.ms) }))} />,
    'Top scorers': <Rows empty="No goals yet. The futsal court is open." rows={board.scorers.map((r, i) => ({ key: `${i}`, name: r.name, sub: r.hostel, value: String(r.goals) }))} />,
    Hostels: <>
      <Rows empty="No points yet this week." rows={board.hostels.map((r) => ({ key: r.hostel, name: r.hostel, sub: `${r.players} playing`, value: r.points.toFixed(1) }))} />
      <p className="mt-3 text-xs opacity-80">XP earned this week by each hostel's best {LEAGUE_TOP} players, divided by {LEAGUE_TOP}. Starts again every Monday.</p>
    </>,
    'Light the Way': <>
      {(['solo', 'group'] as const).map((kind) => <section key={kind} className="mb-3">
        <h3 className="mb-1 text-sm font-semibold">{kind === 'solo' ? 'Alone' : 'With friends'}</h3>
        <Rows empty="Nobody has lit all five lanterns yet." rows={board[kind].map((r, i) => ({ key: `${i}`, name: r.name, sub: r.hostel, value: lapTime(r.ms) }))} />
      </section>)}
      <p className="text-xs opacity-80">Five old lanterns stand in The Woods, somewhere new on every visit. Light them all.</p>
    </>,
    You: <You />,
  };
  return (
    <Dialog title="Leaderboard">
      <div role="tablist" className="mb-3 flex flex-wrap gap-1 text-xs">
        {TABS.map((t) => <button key={t} role="tab" aria-selected={tab === t} className="btn !px-2 !py-1.5 aria-selected:bg-marigold aria-selected:font-semibold aria-selected:text-ink" onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div role="tabpanel" className="max-h-[55vh] overflow-y-auto">{panes[tab]}</div>
    </Dialog>
  );
}
