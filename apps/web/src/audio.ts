import { type Channel, gainOf } from './levels.ts';
import { HEADROOM, limitCurve } from './limit.ts';
import { get, useStore } from './store.ts';

let ctx: AudioContext | undefined;
export const audioContext = () => ctx;
let out: GainNode | undefined;
/** Everything that makes a sound connects here and never straight to the speakers: a limiter stands in between. */
export function speakers(ctx: AudioContext) {
  if (!out) {
    const g = (out = new GainNode(ctx, { gain: get().muted ? 0 : 1 / HEADROOM }));
    // Mute works here as well, so that notes already on their way fall silent too.
    useStore.subscribe((s, was) => { if (s.muted !== was.muted) g.gain.setTargetAtTime(s.muted ? 0 : 1 / HEADROOM, ctx.currentTime, 0.02); });
    out.connect(new WaveShaperNode(ctx, { curve: limitCurve() })).connect(ctx.destination);
  }
  return out;
}
/** A way into `to` that follows one of the volume sliders. */
export function channel(ctx: AudioContext, c: Channel, to: AudioNode) {
  const g = new GainNode(ctx, { gain: gainOf(c, get().levels[c]) });
  useStore.subscribe((s, was) => { if (s.levels[c] !== was.levels[c]) g.gain.setTargetAtTime(gainOf(c, s.levels[c]), ctx.currentTime, 0.05); });
  g.connect(to);
  return g;
}
/** Must first be called from a click or tap, or browsers keep it silent. */
export function unlockAudio() {
  ctx ??= new AudioContext();
  void ctx.resume();
}

let effects: GainNode | undefined;
function notes(freqs: number[], gap: number, length: number, type: OscillatorType = 'triangle', volume = 0.12) {
  if (!ctx || get().muted) return;
  const to = (effects ??= channel(ctx, 'effects', speakers(ctx)));
  freqs.forEach((f, i) => {
    const at = ctx!.currentTime + i * gap;
    const osc = ctx!.createOscillator(), gain = ctx!.createGain();
    osc.type = type;
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(to);
    osc.start(at);
    osc.stop(at + length);
  });
}
export const sfx = {
  pickup: () => notes([784, 1047, 1319], 0.07, 0.35),
  countdown: () => notes([440, 440, 440], 1, 0.2, 'square', 0.05),
  start: () => notes([523, 659, 784, 1047], 0.08, 0.4),
  stamp: () => notes([120, 70, 880], 0.09, 0.16, 'sine', 0.3),
  finish: () => notes([1047, 784, 988, 1319], 0.16, 0.7),
  kick: () => notes([170, 85], 0.03, 0.14, 'sine', 0.35),
  whistle: () => notes([2350, 2500, 2350, 2500, 2350], 0.045, 0.09, 'square', 0.035),
  goal: () => notes([392, 523, 659, 784, 1047, 784, 1047], 0.09, 0.45, 'sawtooth', 0.07),
  gate: () => notes([880, 1175], 0.06, 0.18, 'triangle', 0.1),
  level: () => notes([523, 659, 784, 1047, 1319], 0.1, 0.5, 'triangle', 0.12),
  photo: () => notes([880, 880, 880, 880, 880], 1, 0.12, 'sine', 0.08),
  strike: () => notes([62, 93, 740, 1109], 0.05, 0.8, 'sine', 0.22),
  shutter: () => notes([1900, 900], 0.05, 0.06, 'square', 0.06),
  message: () => notes([660], 0, 0.12, 'sine', 0.05),
};
