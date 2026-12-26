import { COOLDOWN, WOODS_GATE, istDay, type Power } from '@iter/shared';
import { loadList, saveList } from './listFile.ts';
import { clear, findPath, mayStand, type Spot } from './nav.ts';

interface Saved { saved: number; /** The day (istDay) of the last free momos. */ momos: number }
const isSaved = (x: unknown): x is Saved => { const s = x as Partial<Saved> | null; return !!s && Number.isInteger(s.saved) && Number.isInteger(s.momos); };

/** What the one Guardian has used and done. Kept for the whole server, so that leaving and coming back resets nothing. */
export class Powers {
  private at = new Map<Power, number>();
  private kept: Saved;
  private file: string | undefined;
  constructor(file?: string) {
    this.file = file;
    this.kept = (file && loadList(file, isSaved)[0]) || { saved: 0, momos: 0 };
  }
  get saved() { return this.kept.saved; }
  left(p: Power, now: number) { return Math.max(0, (this.at.get(p) ?? -Infinity) + COOLDOWN[p] - now); }
  use(p: Power, now: number) { this.at.set(p, now); }
  count() { this.kept.saved++; this.save(); }
  mayTreat(real: number) { return this.kept.momos < istDay(real); }
  treat(real: number) { this.kept.momos = istDay(real); this.save(); }
  state(now: number, real: number) {
    return { ready: Object.fromEntries((Object.keys(COOLDOWN) as Power[]).map((p) => [p, Math.round(this.left(p, now))])) as Record<Power, number>, saved: this.saved, momos: this.mayTreat(real) };
  }
  private save() { if (this.file) saveList(this.file, [this.kept]); }
}

const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
/** Somewhere to stand 8 to 12 m from someone in the woods, with a way to them, as far from what hunts them as it can be, and out of the fog that covers the screen at the gate. */
export function spotBeside(who: Spot, hunter: Spot | undefined): Spot | undefined {
  const all = [10, 9, 11, 8.3, 11.7].flatMap((r) => Array.from({ length: 16 }, (_, i) => ({ x: who.x + Math.sin(i * 0.3927) * r, z: who.z + Math.cos(i * 0.3927) * r })))
    .filter((p) => p.x > WOODS_GATE.x + 3 && mayStand(p.x, p.z) && (!hunter || far(p, hunter) > 6));
  if (hunter) all.sort((a, b) => far(b, hunter) - far(a, hunter));
  return all.find((p) => clear(p, who)) ?? all.slice(0, 12).find((p) => (findPath(p, who)?.length ?? Infinity) < 25);
}
