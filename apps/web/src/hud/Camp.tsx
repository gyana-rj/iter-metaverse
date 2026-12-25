import { CHORDS, TRACKS } from '@iter/shared';
import { useState } from 'react';
import { photoIn } from '../camp/state.ts';
import { doCamp, playChord } from '../net.ts';
import { set, useStore } from '../store.ts';
import { Dialog } from './Modals.tsx';
import { useSeconds } from './Hud.tsx';
import { BigNumber } from './Race.tsx';

/** Everything you can start from your seat. */
export function CampMenu() {
  const camp = useStore((s) => s.camp), close = () => set({ modal: 'none' });
  const go = (f: () => void) => () => { f(); close(); }, guitar = camp.held.some((h) => h.thing === 'guitar');
  const songs = (label: (t: string) => string, run: (n: number) => void, off = -1) => TRACKS.map((t, n) => <button key={t.name} className="btn !py-2.5" disabled={n === off} onClick={go(() => run(n))}>{label(t.name)}</button>);
  return (
    <Dialog title="At the camp">
      <div className="grid grid-cols-2 gap-2 text-sm">
        <button className="btn !py-2.5" onClick={go(() => doCamp('stick'))}>Toast a marshmallow</button>
        <button className="btn !py-2.5" onClick={go(() => doCamp('chai'))}>Pour some chai</button>
        <button className="btn !py-2.5" disabled={guitar} onClick={go(() => doCamp('guitar'))}>{guitar ? 'Guitar is in use' : 'Play the guitar'}</button>
        <button className="btn !py-2.5" disabled={!!camp.story} onClick={go(() => doCamp('story'))}>Tell a story</button>
        <button className="btn !py-2.5" disabled={!!camp.photo} onClick={go(() => doCamp('photo'))}>Group photo</button>
        <button className="btn !py-2.5" onClick={go(() => doCamp('stand'))}>Stand up</button>
      </div>
      <h3 className="mt-4 mb-1.5 text-sm">{camp.party ? 'Change the music' : 'Suggest a party'}</h3>
      <div className="grid grid-cols-3 gap-2 text-sm">{camp.party ? songs((t) => t, (n) => doCamp('track', n), camp.party.track) : songs((t) => t, (n) => doCamp('party', n))}</div>
      {camp.party && <button className="btn mt-2 w-full !py-2.5 text-sm" disabled={!!camp.vote} onClick={go(() => doCamp('party'))}>Suggest ending the party</button>}
      <p className="mt-2 text-xs opacity-75">It {camp.party ? 'ends' : 'starts'} when half the camp agrees.</p>
    </Dialog>
  );
}

/** What is going on, in the column at the top. */
export function CampStatus() {
  const { vote, party, story } = useStore((s) => s.camp), woods = useStore((s) => s.woods), players = useStore((s) => s.players), myId = useStore((s) => s.myId);
  const name = (id: number | undefined) => players.find((p) => p.id === id)?.name ?? 'Someone';
  const text = !woods ? '' : story ? (story === myId ? 'You have the torch. Tell your story in the chat.' : `${name(story)} tells a story`)
    : vote ? `${vote.ids[0] === myId ? 'You suggest' : `${name(vote.ids[0])} suggests`} ${party ? 'ending the party' : `a party: ${TRACKS[vote.track]!.name}`} (${vote.ids.length} of ${vote.need})`
    : party ? `Party: ${TRACKS[party.track]!.name}` : '';
  return text ? <p role="status" className="glass max-w-64 short:max-w-72 rounded-xl px-3 py-1.5 text-center text-xs">{text}</p> : null;
}

/** The storyteller's words, large, for everyone who sits and listens. */
export function StoryLine() {
  const teller = useStore((s) => s.camp.story), line = useStore((s) => s.bubbles[s.camp.story]?.text), sits = useStore((s) => s.camp.seats.includes(s.myId));
  if (!teller || !line || !sits) return null;
  return <p role="status" className="pointer-events-none absolute top-[15%] short:top-14 left-1/2 z-10 w-[min(44rem,calc(100vw-3rem))] short:w-[min(24rem,46vw)] -translate-x-1/2 text-center text-3xl short:text-lg leading-snug font-semibold text-stone [text-shadow:0_2px_10px_rgb(0_0_0/0.95),0_0_3px_rgb(0_0_0)]">{line}</p>;
}

export function PhotoCount() {
  const camp = useStore((s) => s.camp), left = useSeconds(performance.now() + photoIn(), camp.photo > 0);
  return camp.photo && left ? <BigNumber left={left} /> : null;
}

/** Six chords in one row, where the bottom bar was. */
export function Chords() {
  const chord = useStore((s) => s.chord), touch = useStore((s) => s.touch);
  return (
    <div role="group" aria-label="Chords" className="glass absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 gap-1 rounded-xl p-1.5 text-sm">
      {CHORDS.map((c, n) => <button key={c.name} aria-pressed={chord === n} onPointerDown={() => playChord(n)} className={`min-w-10 touch-none rounded-lg px-2 py-1.5 font-semibold ${chord === n ? 'bg-marigold text-ink' : 'bg-stone/10'}`}>{!touch && <kbd className="mr-1 font-normal opacity-70">{n + 1}</kbd>}{c.name}</button>)}
    </div>
  );
}

export function PhotoView() {
  const photo = useStore((s) => s.photo), [named, setNamed] = useState(true);
  if (!photo) return null;
  const url = named ? photo.named : photo.plain;
  return (
    <Dialog title="Group photo">
      <img src={url} alt="Everyone at the camp" className="w-full rounded-lg" />
      <div className="mt-3 flex items-center justify-between text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={named} onChange={(e) => setNamed(e.target.checked)} />Name tags</label>
        <a className="btn-main" href={url} download="camp.jpg">Download</a>
      </div>
    </Dialog>
  );
}
