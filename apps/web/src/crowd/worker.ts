import { crowdPlan } from '@iter/shared';
import { murmur } from './murmur.ts';

onmessage = ({ data }: MessageEvent<{ day: number; part: number } | { rate: number }>) => {
  if ('rate' in data) { const made = murmur(data.rate, Math.random); (postMessage as (m: unknown, t: Transferable[]) => void)({ murmur: made }, [made.buffer]); }
  else postMessage({ key: `${data.day} ${data.part}`, groups: crowdPlan(data.day, data.part) });
};
