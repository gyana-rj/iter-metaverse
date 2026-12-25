import { VOICE_MAX } from '@iter/shared';
import { set, useStore } from '../store.ts';
import { joinVoice, leaveVoice, setAlways } from '../voice.ts';
import { Dialog } from './Modals.tsx';
import { Name } from './People.tsx';

const KEY = 'iter-voice-kind';
const agreed = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };

/** Beside the fire: join voice, or see who speaks and whether your microphone is live. */
export function VoiceBar() {
  const ids = useStore((s) => s.camp.voice), atCamp = useStore((s) => s.atCamp), voice = useStore((s) => s.voice), touch = useStore((s) => s.touch), players = useStore((s) => s.players), myId = useStore((s) => s.myId);
  if (!atCamp || !ids) return null;
  const full = ids.length >= VOICE_MAX, talking = players.filter((p) => p.id !== myId && voice.speaking.includes(p.id));
  return (
    <section aria-label="Voice chat" className={`absolute right-3 z-10 flex flex-col items-end gap-1.5 text-sm ${touch ? 'top-34 short:top-21' : 'bottom-18 xl:bottom-3'}`}>
      {talking.map((p) => <span key={p.id} className="glass rounded-xl border-green-400! px-3 py-1.5 shadow-[0_0_10px_rgb(74_222_128/0.6)]"><Name id={p.id} name={p.name} /></span>)}
      <p role="status" className="sr-only">{voice.on ? (voice.live ? 'Your microphone is live' : 'Your microphone is off') : ''}</p>
      {voice.on ? (
        <button className={`glass rounded-xl px-3 py-2 ${voice.live ? 'bg-green-600! font-semibold' : ''}`} onClick={() => set({ modal: 'voice' })}>
          <span aria-hidden className={`mr-1.5 inline-block size-2.5 rounded-full ${voice.live ? 'bg-stone' : 'bg-stone/30'}`} />{voice.live ? 'Mic is live' : 'Mic is off'}<span className="ml-2 text-xs opacity-80">{ids.length} in voice</span>
        </button>
      ) : (
        <div className="glass rounded-xl p-2 text-center">
          <button className="btn-main w-full !px-3 !py-1.5" disabled={full || voice.asking} onClick={() => (agreed() ? void joinVoice() : set({ modal: 'voice' }))}>{full ? 'Voice is full' : voice.asking ? 'Joining' : 'Join voice'}</button>
          <p className="mt-1 text-[0.7rem] opacity-85">{full ? 'You can still use text.' : 'Never recorded or stored'}</p>
        </div>
      )}
    </section>
  );
}

export function VoiceBox() {
  const voice = useStore((s) => s.voice), ids = useStore((s) => s.camp.voice) ?? [], players = useStore((s) => s.players), muted = useStore((s) => s.muteList), touch = useStore((s) => s.touch), myId = useStore((s) => s.myId);
  if (!voice.on) return (
    <Dialog title="Voice chat">
      <p>Be kind. Voice is live and not recorded. You can mute or report anyone.</p>
      <p className="mt-2 text-sm opacity-80">Your browser will ask to use the microphone. It is heard only while you {touch ? 'hold Talk' : 'hold V'}, unless you choose always on.</p>
      <button className="btn-main mt-4 w-full" onClick={() => { try { localStorage.setItem(KEY, '1'); } catch { /* private browsing: it asks again next time */ } set({ modal: 'none' }); void joinVoice(); }}>Join voice</button>
    </Dialog>
  );
  return (
    <Dialog title={`Voice, ${ids.length} of ${VOICE_MAX}`}>
      <ul className="max-h-60 short:max-h-28 space-y-1 overflow-y-auto text-sm">
        {players.filter((p) => ids.includes(p.id)).map((p) => (
          <li key={p.id}><button className={`btn flex w-full justify-between !py-2 ${voice.speaking.includes(p.id) ? 'outline-2 outline-green-400' : ''}`} disabled={p.id === myId} onClick={() => set({ modal: 'person', person: { id: p.id, name: p.name } })}>
            <span className="font-semibold">{p.name}{p.id === myId && ' (you)'}</span><span className="text-xs opacity-75">{muted.includes(p.id) ? 'Muted by you' : voice.speaking.includes(p.id) ? 'Speaking' : ''}</span>
          </button></li>
        ))}
      </ul>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={voice.always} onChange={(e) => setAlways(e.target.checked)} />Microphone always on (otherwise {touch ? 'hold Talk' : 'hold V'})</label>
      <button className="btn mt-3 w-full !py-2.5 text-sm" onClick={() => { leaveVoice(); set({ modal: 'none' }); }}>Leave voice</button>
      <p className="mt-2 text-xs opacity-75">Voice is live. It is never recorded or stored.</p>
    </Dialog>
  );
}
