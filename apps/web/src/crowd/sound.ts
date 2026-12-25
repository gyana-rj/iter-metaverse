import { audioContext, channel, speakers } from '../audio.ts';
import { makeMurmur } from './state.ts';

const LOUDEST = 0.085; // under a player's voice, and under the futsal whistle
let gain: GainNode | undefined, asked = false;
/** The talk of `n` students around the listener, louder with every one of them. */
export function chatter(n: number) {
  const ctx = audioContext();
  if (!ctx) return;
  if (!gain && !asked && n > 2) {
    asked = true;
    void makeMurmur(ctx.sampleRate).then((made) => {
      const buffer = ctx.createBuffer(1, made.length, ctx.sampleRate);
      buffer.copyToChannel(made as Float32Array<ArrayBuffer>, 0);
      const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
      gain = new GainNode(ctx, { gain: 0 });
      source.connect(gain).connect(channel(ctx, 'ambience', speakers(ctx)));
      source.start();
    });
  }
  gain?.gain.setTargetAtTime(loudness(n), ctx.currentTime, 0.8);
}
export const loudness = (n: number) => LOUDEST * Math.min(1, Math.max(0, n - 2) / 38) ** 0.7;
