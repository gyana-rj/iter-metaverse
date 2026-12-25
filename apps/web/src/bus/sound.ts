import type { BusNo } from '@iter/shared';
import { audioContext, channel, speakers } from '../audio.ts';
import { me } from '../net.ts';
import { get } from '../store.ts';
import { buses } from './state.ts';

let effects: GainNode | undefined;
const out = (ctx: AudioContext) => (effects ??= channel(ctx, 'effects', speakers(ctx)));
const loud = (b: BusNo) => { if (get().woods) return 0; if (me.bus?.bus === b) return 0.7; const { x, z } = buses[b]!.pose, d = Math.hypot(x - me.x, z - me.z); return d > 90 ? 0 : Math.min(1, (7 / Math.max(d, 1)) ** 1.3); };

interface Engine { gain: GainNode; low: BiquadFilterNode; parts: OscillatorNode[] }
const engines: (Engine | undefined)[] = [];
/** A diesel: two low saws a little apart, duller when it idles. */
function engine(ctx: AudioContext): Engine {
  const gain = new GainNode(ctx, { gain: 0 }), low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 200, Q: 0.6 });
  const parts = [1, 1.51, 0.5].map((k) => { const o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: 38 * k }); o.connect(low); o.start(); return o; });
  low.connect(gain).connect(out(ctx));
  return { gain, low, parts };
}
/** A few times a second. */
export function hum() {
  const ctx = audioContext();
  if (!ctx) return;
  buses.forEach((d, b) => {
    const l = d.engine && d.leg !== 'gone' ? loud(b as BusNo) : 0, e = engines[b] ?? (l > 0 ? (engines[b] = engine(ctx)) : undefined);
    if (!e) return;
    const now = ctx.currentTime, turns = 36 + d.v * 5 + (d.v % 1.9) * 9; // it changes up as it goes faster
    e.gain.gain.setTargetAtTime(l * 0.13, now, 0.25);
    e.low.frequency.setTargetAtTime(170 + d.v * 45, now, 0.25);
    e.parts.forEach((o, i) => o.frequency.setTargetAtTime(turns * [1, 1.51, 0.5][i]!, now, 0.2));
  });
}
/** Two notes together, pressed twice. */
export function horn(b: BusNo) {
  const ctx = audioContext(), l = loud(b);
  if (!ctx || !l) return;
  for (const [at, long] of [[0, 0.16], [0.26, 0.55]] as const) for (const f of [349, 440]) {
    const t = ctx.currentTime + at, o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f }), low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1500 }), g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16 * l, t + 0.02);
    g.gain.setValueAtTime(0.16 * l, t + long);
    g.gain.linearRampToValueAtTime(0, t + long + 0.05);
    o.connect(low).connect(g).connect(out(ctx));
    o.start(t);
    o.stop(t + long + 0.1);
  }
}
/** The doors let their air out. */
export function hiss(b: BusNo) {
  const ctx = audioContext(), l = loud(b);
  if (!ctx || !l) return;
  const n = Math.floor(ctx.sampleRate * 0.7), noise = ctx.createBuffer(1, n, ctx.sampleRate), d = noise.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp((-5 * i) / n) * Math.min(1, i / 300);
  const s = new AudioBufferSourceNode(ctx, { buffer: noise });
  s.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 2200 })).connect(new GainNode(ctx, { gain: 0.12 * l })).connect(out(ctx));
  s.start();
}
