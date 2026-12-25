import type { Group } from '@iter/shared';
import { groupsAt, partsAt } from '@iter/shared';

/** What other parts of the game may know about the students who are not players. */
export const crowd = { /** Some of them are walking through the Main Gate. */ atGate: false, /** How many are out by the plan, and drawn, for tests. */ out: 0, shown: 0, near: 0, share: 0 };

let worker: Worker | undefined;
const plans = new Map<string, Group[] | 'asked'>(), waiting: ((d: Float32Array) => void)[] = [];
function ask(order: { day: number; part: number } | { rate: number }) {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ key: string; groups: Group[] } | { murmur: Float32Array }>) => { if ('murmur' in data) waiting.shift()?.(data.murmur); else plans.set(data.key, data.groups); };
  }
  worker.postMessage(order);
}
/** Planning half a day of walks takes long enough to be seen, so a worker does it, and does the next part five minutes early. */
export function groupsNow(now: number): Group[] {
  for (const { day, part } of [...partsAt(now), ...partsAt(now + 300_000)]) {
    const key = `${day} ${part}`;
    if (plans.has(key)) continue;
    if (plans.size > 5) plans.delete(plans.keys().next().value!);
    plans.set(key, 'asked');
    ask({ day, part });
  }
  return groupsAt(now, (day, part) => { const p = plans.get(`${day} ${part}`); return p && p !== 'asked' ? p : []; });
}
export const makeMurmur = (rate: number) => new Promise<Float32Array>((done) => { waiting.push(done); ask({ rate }); });
