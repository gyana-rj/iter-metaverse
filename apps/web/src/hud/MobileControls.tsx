import { type PointerEvent, useEffect, useRef } from 'react';
import { ACTIONS, input, pressKick, releaseKick, stick } from '../input.ts';
import { useStore } from '../store.ts';
import { talk } from '../voice.ts';

const R = 52;
const BIG = 'glass size-20 touch-none rounded-full font-semibold active:bg-stone/40';
export function MobileControls() {
  const actions = useStore((s) => s.actions), pitch = useStore((s) => s.onPitch), riding = useStore((s) => s.riding), sits = useStore((s) => (s.woods && s.camp.seats.includes(s.myId)) || s.seats.some(([id]) => id === s.myId));
  // In voice, holding to talk takes the place of Jump.
  const talkButton = useStore((s) => s.voice.on && !s.voice.always), live = useStore((s) => s.voice.live);
  const knob = useRef<HTMLDivElement>(null), finger = useRef(-1);
  const put = (x: number, y: number) => {
    Object.assign(stick, { x: x / R, y: -y / R });
    knob.current!.style.transform = `translate(${x}px, ${y}px)`;
  };
  useEffect(() => () => void Object.assign(stick, { x: 0, y: 0 }), []);
  const track = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== finger.current) return;
    const b = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2, k = Math.min(1, R / (Math.hypot(x, y) || 1));
    put(x * k, y * k);
  };
  const release = (e: PointerEvent) => {
    if (e.pointerId !== finger.current) return;
    finger.current = -1;
    put(0, 0);
  };
  return (
    <>
      <div className="glass absolute bottom-20 left-5 short:bottom-3 short:left-3 z-10 grid size-32 touch-none place-items-center rounded-full" aria-label="Movement stick" role="application"
        onPointerDown={(e) => { finger.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); track(e); }}
        onPointerMove={track} onPointerUp={release} onPointerCancel={release}>
        <div ref={knob} className="size-14 rounded-full bg-stone/70" />
      </div>
      <div className="absolute pointer-events-none right-5 bottom-44 short:right-40 short:bottom-16 z-10 flex flex-col items-end gap-3 short:gap-1.5 *:pointer-events-auto">
        {actions.filter((a) => a !== 'dismount').map((a) => <button key={a} className="btn-main touch-none" onPointerDown={ACTIONS[a].run}>{ACTIONS[a].label}</button>)}
      </div>
      <div className="absolute right-5 bottom-20 short:right-3 short:bottom-3 z-10">
        {riding ? <button className={BIG} onPointerDown={ACTIONS.dismount.run}>Get off</button>
          : pitch ? <button className={BIG} onPointerDown={pressKick} onPointerUp={releaseKick} onPointerCancel={releaseKick}>Kick</button>
          : talkButton ? <button className={`${BIG} ${live ? 'bg-green-600!' : ''}`} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); talk(true); }} onPointerUp={() => talk(false)} onPointerCancel={() => talk(false)}>{live ? 'Live' : 'Talk'}</button>
          : !sits && <button className={BIG} onPointerDown={() => { input.jump = true; }}>Jump</button>}
      </div>
    </>
  );
}
