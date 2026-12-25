import { LAYERS, type Layer, SOUNDS, type Sound, whistle } from './synth.ts';

/** Makes sounds away from the picture: some take 50 ms, which would show as a stutter at the worst moment. */
export interface Order { id: number; name: Sound | Layer; rate: number; gaps: readonly number[] }
onmessage = ({ data: { id, name, rate, gaps } }: MessageEvent<Order>) => {
  const made = name === 'whistle' ? whistle(rate, Math.random, gaps) : { ...SOUNDS, ...LAYERS }[name](rate, Math.random);
  (postMessage as (m: unknown, t: Transferable[]) => void)({ id, made }, [made.buffer]);
};
