import { AnnounceBox } from '../guardian/Bar.tsx';
import { MAX_TEXT, cleanText } from '@iter/shared';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { send } from '../net.ts';
import { set, useStore } from '../store.ts';
import { CampMenu, PhotoView } from './Camp.tsx';
import { FeeSlip } from './FeeSlip.tsx';
import { CardView, ChoosePass } from './IdCard.tsx';
import { People, Person } from './People.tsx';
import { VoiceBox } from './Voice.tsx';
import { Ranks } from './Ranks.tsx';
import { GateBox } from './WoodsHud.tsx';

export function Dialog({ title, wide, children }: { title: string; /** Two columns on a phone held sideways. */ wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), outside = useRef(false);
  useEffect(() => ref.current!.showModal(), []);
  return (
    <dialog ref={ref} onClose={() => set({ modal: 'none' })} onPointerDown={(e) => { outside.current = e.target === ref.current; }} onClick={(e) => outside.current && e.target === ref.current && ref.current.close() /* the tap that opened the box ends here too, and must not close it */} aria-label={title}
      className={`glass !bg-ink/95 m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl p-0 backdrop:bg-black/40 ${wide ? 'short:w-[min(42rem,calc(100vw-2rem))]' : ''}`}>
      <div className="p-5">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2><button className="btn text-sm" onClick={() => ref.current!.close()}>Close</button></div>
        {children}
      </div>
    </dialog>
  );
}

function Notices() {
  const notices = useStore((s) => s.notices), admin = useStore((s) => s.reports !== null), message = useStore((s) => s.toast);
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send({ t: 'notice', text });
  };
  // Clear only once the server has accepted it, so a rate limit never eats the text.
  useEffect(() => setText((t) => (cleanText(t) === notices[0]?.text ? '' : t)), [notices]);
  return (
    <Dialog title="Campus noticeboard">
      <form onSubmit={submit}>
        <label className="text-sm">Post a notice<textarea className="field mt-1 resize-none" rows={2} maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} /></label>
        <div className="mt-2 flex items-center justify-between text-sm"><span>{text.length}/{MAX_TEXT}</span><button className="btn-main" disabled={!text.trim()}>Post notice</button></div>
        <p role="status" className="min-h-5 text-sm text-marigold">{message}</p>
      </form>
      <ul className="mt-2 max-h-64 space-y-2 overflow-y-auto break-words select-text">
        {notices.map((n) => (
          <li key={n.id} className="rounded-lg bg-stone p-3 text-ink">
            <p>{n.text}</p>
            <p className="mt-1 text-xs opacity-75">{n.author}, {n.badge}, {new Date(n.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{admin && <button className="ml-3 cursor-pointer font-semibold text-brick underline" onClick={() => send({ t: 'admin', act: 'delete', id: n.id })}>Delete</button>}</p>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

const CONTROLS = [
  ['Move', 'W A S D or arrow keys'], ['Sprint', 'Hold Shift'], ['Jump', 'Space'], ['Futsal kick', 'Space, hold for power'], ['Look around', 'Drag'], ['Zoom', 'Scroll or pinch'], ['Lantern', 'F, in The Woods'], ['Guitar', '1 to 6 for chords, E to strum'],
  ['ID card', 'E at the Main Gate, C to look at a friend\'s'], ['Pay fees', 'E at the Fee Counter in A-Block'], ['College bus', 'E at the open door to board, E to get off when it stands still, R for another seat'], ['Shops', 'E for the menu, then E to eat, R to take a momo or read, F to put away'], ['Ice block', 'F to put it down, walk into it to push'], ['Emotes', '1 wave, 2 cheer, 3 dance'], ['Join, ride, read', 'E'], ['Scooter', 'W to go, S to brake, A D to steer'], ['Group race, ghost', 'R and G at the start line'], ['Leaderboard', 'L'], ['Chat', 'Enter'], ['Voice at the camp', 'Hold V'], ['Leave a box', 'Esc'],
];
function Help() {
  const touch = useStore((s) => s.touch), muted = useStore((s) => s.muted);
  return (
    <Dialog title="Controls">
      <dl className="grid grid-cols-[8.5rem_1fr] gap-y-1.5 text-sm">{CONTROLS.map(([k, v]) => <div key={k} className="contents"><dt className="opacity-75">{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="mt-3 text-sm opacity-90">On a phone, push the stick to its edge to sprint.</p>
      <p className="mt-3 text-sm opacity-90">Relic Rush: collect as many glowing items as you can in 60 seconds. They show as yellow dots on the map.</p>
      <p className="mt-3 text-sm opacity-90">Time trial: ride out of the start gate, through every glowing arch, and back. Scooters are quick on roads and slow on grass.</p>
      <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Camp: light the fire</summary>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5 opacity-90">
          <li>Go to the camp in The Woods, stand up and have empty hands.</li>
          <li>At the pile of firewood, {touch ? 'tap' : 'press E for'} Take a log.</li>
          <li>Beside the fire, {touch ? 'tap' : 'press E for'} Add the log.</li>
        </ol>
        <p className="mt-1.5 opacity-90">A full fire sinks to embers in 10 minutes. Each log adds 3 minutes, and four bring it back from embers. Everyone shares the same fire.</p>
      </details>
      <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Camp: talk with your microphone</summary>
        <ol className="mt-1.5 list-decimal space-y-1 pl-5 opacity-90">
          <li>At the camp, {touch ? 'tap' : 'click'} Join voice and allow the microphone.</li>
          <li>{touch ? 'Hold the Talk button' : 'Hold V'} while you speak. The label turns green: Mic is live.</li>
          <li>To keep it on, {touch ? 'tap' : 'click'} Mic is off and tick Microphone always on.</li>
        </ol>
        <p className="mt-1.5 opacity-90">Up to 8 people at the camp can talk. Walk away and you leave voice. Turning Sound off also turns your microphone off. Nothing is recorded or stored. Use headphones to avoid an echo.</p>
      </details>
      <div className="mt-4 space-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={touch} onChange={(e) => set({ touch: e.target.checked })} />Show touch controls</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!muted} onChange={(e) => set({ muted: !e.target.checked })} />Sound</label>
      </div>
    </Dialog>
  );
}

export function Modals() {
  const modal = useStore((s) => s.modal);
  return modal === 'announce' ? <AnnounceBox /> : modal === 'notices' ? <Notices /> : modal === 'help' ? <Help /> : modal === 'ranks' ? <Ranks /> : modal === 'people' ? <People /> : modal === 'person' ? <Person /> : modal === 'camp' ? <CampMenu /> : modal === 'photo' ? <PhotoView /> : modal === 'voice' ? <VoiceBox /> : modal === 'gate' ? <GateBox /> : modal === 'pass' ? <ChoosePass /> : modal === 'card' ? <CardView /> : modal === 'slip' ? <FeeSlip /> : null;
}
