import { EMOTES, type EmoteId, clockText } from '@iter/shared';
import { useEffect, useState } from 'react';
import { campusNow } from '../clock.ts';
import { Announcement, GuardianBar, Invitation } from '../guardian/Bar.tsx';
import { ACTIONS, inMatch } from '../input.ts';
import { choose, emote, send } from '../net.ts';
import type { Channel } from '../levels.ts';
import { saveLevel, set, useStore, type Quality } from '../store.ts';
import { BusNotice } from './Bus.tsx';
import { CampStatus, Chords, PhotoCount, StoryLine } from './Camp.tsx';
import { Chat, QuickReactions } from './Chat.tsx';
import { Guide, Stretch } from './Guide.tsx';
import { LineStatus } from './FeeSlip.tsx';
import { GuardSpeech, ShowMyId } from './IdCard.tsx';
import { Minimap } from './Minimap.tsx';
import { Coins, OrderStatus, ShopModals } from './ShopMenu.tsx';
import { Banner, PowerBar, Scoreboard } from './Match.tsx';
import { MobileControls } from './MobileControls.tsx';
import { Modals } from './Modals.tsx';
import { usePanel } from './usePanel.ts';
import { VoiceBar } from './Voice.tsx';
import { LightStatus } from './WoodsHud.tsx';
import { BigNumber, LapTimer, RaceBoard, RaceOverlay, Results } from './Race.tsx';

/** Two-way switch: [value, label] pairs. */
function Switch<T>({ label, value, options, onPick }: { label: string; value: T; options: readonly (readonly [T, string])[]; onPick: (v: T) => void }) {
  return (
    <div className="mt-1.5 flex overflow-hidden rounded-lg text-xs" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={text} aria-pressed={value === v} onClick={() => onPick(v)}
          className={`cursor-pointer px-3 py-1 ${value === v ? 'bg-marigold font-semibold text-ink' : 'bg-stone/10'}`}>{text}</button>
      ))}
    </div>
  );
}

const SLIDERS: readonly (readonly [Channel, string])[] = [['ambience', 'Music and ambience'], ['effects', 'Effects'], ['voices', 'Voices']];
function Volumes() {
  const levels = useStore((s) => s.levels);
  return SLIDERS.map(([c, text]) => (
    <label key={c} className="mt-2 block text-xs"><span className="flex justify-between">{text}<span className="tabular-nums">{Math.round(levels[c] * 100)}%</span></span>
      <input type="range" min={0} max={1} step={0.05} value={levels[c]} aria-valuetext={`${Math.round(levels[c] * 100)}%`} className="block h-6 w-full accent-marigold" onChange={(e) => saveLevel(c, Number(e.target.value))} onPointerUp={(e) => e.currentTarget.blur() /* or the walking keys would stay off */} />
    </label>
  ));
}

/** The hour on campus, which is the same for everyone. */
function Clock() {
  const [text, setText] = useState('');
  useEffect(() => {
    const tick = () => { const now = campusNow(); if (now === undefined) return; const { day, time } = clockText(now); setText(`${day.slice(0, 3)} ${time}`); };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, []);
  return text && <p className="text-xs whitespace-nowrap tabular-nums">{text}</p>;
}

function TopLeft() {
  const quality = useStore((s) => s.quality), touch = useStore((s) => s.touch);
  const [open, setOpen] = usePanel('settings');
  const status = useStore((s) => s.status), count = useStore((s) => s.players.length), view = useStore((s) => s.view), courage = useStore((s) => s.courage), woods = useStore((s) => s.woods);
  return (
    <header data-corner className={`glass absolute top-3 left-3 max-h-[calc(100dvh-1.5rem)] max-w-[calc(100vw-10.5rem)] overflow-y-auto rounded-xl px-3 py-2 ${touch && open ? 'z-20 !bg-ink' : 'z-10'}`}>
      <h1 className="font-semibold">{woods ? 'The Woods' : 'ITER Campus'}</h1>
      <p className="flex items-center gap-1.5 text-xs" role="status">
        <span className={`size-2 rounded-full ${status === 'online' ? 'bg-green-400' : 'bg-amber-400'}`} />
        {status === 'online' ? <button className="-my-1 cursor-pointer py-1 underline decoration-dotted underline-offset-2" aria-label={`${count} online, show players`} onClick={() => set({ modal: 'people' })}>{count} online</button> : 'Reconnecting'}
        <Coins />
      </p>
      <Clock />
      <button className="btn mt-1.5 w-full text-xs" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide settings' : 'Settings'}</button>
      {open && <>
        {/* It is always night in the woods. */}
        {!woods && <><p className="mt-2 text-xs">Light</p><Switch<'campus' | 'day' | 'evening'> label="Light" value={view} options={[['campus', 'Campus time'], ['day', 'Day'], ['evening', 'Evening']]} onPick={(v) => set({ view: v })} /></>}
        <p className="mt-2 text-xs">Graphics</p>
        <Switch<Quality> label="Graphics" value={quality} options={[['high', 'High'], ['balanced', 'Balanced'], ['low', 'Low']]} onPick={(v) => set({ quality: v })} />
        <p className="mt-2 text-xs">The Woods</p>
        <Switch<'scary' | 'calm' | null> label="The Woods" value={courage} options={[['scary', 'Scares'], ['calm', 'Calm']]} onPick={(v) => v && choose(v)} />
        <Volumes />
        <ShowMyId />
      </>}
    </header>
  );
}

export function useSeconds(endsAt: number, active: boolean) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!active) return;
    const tick = () => setLeft(Math.max(0, Math.ceil((endsAt - performance.now()) / 1000)));
    tick();
    const t = setInterval(tick, 200);
    return () => clearInterval(t);
  }, [endsAt, active]);
  return left;
}

function Rush() {
  const rush = useStore((s) => s.rush), myId = useStore((s) => s.myId), touch = useStore((s) => s.touch);
  const left = useSeconds(rush.endsAt, rush.phase === 'running');
  const mine = rush.scores.find((s) => s.id === myId)?.score ?? 0;
  if (rush.phase !== 'running') return null;
  return (
    <div className="glass rounded-xl px-4 py-2 text-center">
      <p className="text-2xl font-semibold tabular-nums">{left}s</p>
      <p className="text-sm">You have {mine}</p>
      {rush.scores[0] && !touch && <p className="text-xs opacity-80">{rush.scores[0].name} leads with {rush.scores[0].score}</p>}
    </div>
  );
}

/** The parts of Relic Rush that take the middle of the screen. */
function RushOverlay() {
  const rush = useStore((s) => s.rush);
  const left = useSeconds(rush.endsAt, rush.phase === 'countdown');
  if (rush.phase === 'countdown') return <BigNumber left={left} />;
  if (rush.phase !== 'podium') return null;
  return <Results title="Relic Rush results" empty="Nobody found a relic this time." rows={rush.scores.map((r) => ({ id: r.id, name: r.name, value: r.score }))} />;
}

/** Timers and scores share one column, so they stack instead of overlapping. */
function TopCentre() {
  const touch = useStore((s) => s.touch), message = useStore((s) => s.toast), woods = useStore((s) => s.woods);
  return (
    <div className={`pointer-events-none absolute z-10 flex flex-col gap-2 ${touch ? 'top-44 left-3 items-start short:top-3 short:left-1/2 short:-translate-x-1/2 short:items-center' : 'top-3 left-1/2 -translate-x-1/2 items-center'}`}>
      <Announcement />
      <Invitation />
      <GuardianBar />
      {!woods && <BusNotice />}
      {!woods && <Rush />}
      <Scoreboard />
      <LapTimer />
      <RaceBoard />
      <CampStatus />
      <LightStatus />
      <Guide />
      <Stretch />
      {/* On phones a message joins this column, because the middle of the screen is where the player is. */}
      {touch && message && <p role="alert" className="glass max-w-48 rounded-xl px-3 py-1.5 text-center text-xs short:max-w-72">{message}</p>}
    </div>
  );
}

function Prompts() {
  const actions = useStore((s) => s.actions), touch = useStore((s) => s.touch);
  return (
    <div className={`pointer-events-none absolute left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2 whitespace-nowrap ${touch ? 'bottom-20 short:bottom-16' : 'bottom-20'}`}>
      {/* The lantern works everywhere in the woods, so it is only announced on the way in. */}
      {!touch && <div className="flex gap-2">{actions.filter((a) => a !== 'lantern').map((a) => <p key={a} className="glass rounded-xl px-4 py-2">Press <kbd className="font-semibold text-marigold">{ACTIONS[a].key}</kbd>: {ACTIONS[a].label}</p>)}</div>}
      <PowerBar />
    </div>
  );
}

function Emotes({ onPick }: { onPick: () => void }) {
  const touch = useStore((s) => s.touch);
  return Object.entries(EMOTES).map(([id, name]) => <button key={id} className="btn !px-2 sm:!px-2.5" onClick={() => { emote(Number(id) as EmoteId); onPick(); }}>{!touch && <kbd className="mr-1 opacity-70">{id}</kbd>}{name}</button>);
}

function BottomBar() {
  const idle = useStore((s) => s.rush.phase === 'idle'), playing = useStore(inMatch), touch = useStore((s) => s.touch), woods = useStore((s) => s.woods);
  const [open, setOpen] = useState(false);
  // Phones swap the whole row for the emotes, so nothing ever pops up over the stick.
  const emotes = touch && open, atCamp = useStore((s) => s.atCamp);
  return (
    <div className={`glass absolute bottom-3 z-10 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-1 rounded-xl p-1.5 text-sm whitespace-nowrap left-1/2 ${touch ? 'short:max-w-[calc(100%-18rem)]' : ''}`}>
      {touch && <button className="btn !px-2" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Back' : 'Emotes'}</button>}
      {(!touch || open) && <Emotes onPick={() => setOpen(false)} />}
      {emotes && atCamp && <QuickReactions />}
      {!emotes && <>
        {/* Landing on the pitch brings up the "Join match" prompt. */}
        <button className="btn-main !px-2 !py-1.5 sm:!px-3" disabled={playing} onClick={() => send({ t: 'teleport', zoneId: 'futsal' })}>Play Futsal</button>
        <button className="btn !px-2 sm:!px-2.5" disabled={!idle || woods} aria-label="Start Relic Rush" onClick={() => send({ t: 'rush:start' })}>{touch ? 'Rush' : 'Relic Rush'}</button>
        <button className="btn !px-2 sm:!px-2.5" onClick={() => set({ modal: 'ranks' })}>{!touch && <kbd className="mr-1 opacity-70">L</kbd>}Ranks</button>
        <button className="btn !px-2 sm:!px-2.5" onClick={() => set({ modal: 'help' })}>{touch ? 'Help' : 'Controls'}</button>
      </>}
    </div>
  );
}

export function Hud() {
  const guitar = useStore((s) => s.woods && s.camp.held.some((h) => h.id === s.myId && h.thing === 'guitar'));
  const joined = useStore((s) => s.profile !== null), woods = useStore((s) => s.woods), touch = useStore((s) => s.touch), message = useStore((s) => s.toast);
  return (
    <>
      {joined && (
        <div className="hud">
          <TopLeft />
          <Minimap />
          <Chat />
          <TopCentre />
          {!woods && <RushOverlay />}
          {!woods && <RaceOverlay />}
          <Banner />
          {woods && <StoryLine />}
          {woods && <PhotoCount />}
          {guitar ? <Chords /> : <BottomBar />}
          {woods && <VoiceBar />}
          {touch && <MobileControls />}
          <Prompts />
          <GuardSpeech />
          <LineStatus />
          <OrderStatus />
        </div>
      )}
      {joined && <Modals />}
      {joined && <ShopModals />}
      {message && !(touch && joined) && <p role="alert" className="glass pointer-events-none absolute bottom-44 left-1/2 z-40 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl px-4 py-2 text-center text-sm">{message}</p>}
    </>
  );
}
