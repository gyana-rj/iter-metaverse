import { PICKUP_RADIUS, RELIC_KINDS, RELIC_SPAWNS, RELICS_LIVE, type Relic, type RushState, type Score } from '@iter/shared';

export const RUSH_TIMINGS = { countdown: 3_000, running: 60_000, podium: 8_000 };
interface Runner { id: number; name: string; x: number; z: number }

/** idle -> countdown -> running -> podium -> idle. Time is passed in, so tests need no clock. */
export class RelicRush {
  phase: RushState['phase'] = 'idle';
  private endsAt = 0;
  private relics: Relic[] = [];
  private scores = new Map<number, Score>();
  private nextId = 1;
  private timings: typeof RUSH_TIMINGS;

  constructor(timings = RUSH_TIMINGS) {
    this.timings = timings;
  }

  start(now: number): boolean {
    if (this.phase !== 'idle') return false;
    this.scores.clear();
    this.enter('countdown', now);
    return true;
  }

  /** Advances the clock. Returns true when the phase changed. */
  tick(now: number): boolean {
    if (this.phase === 'idle' || now < this.endsAt) return false;
    if (this.phase === 'countdown') {
      for (let i = 0; i < RELICS_LIVE; i++) this.relics.push(this.spawn());
      this.enter('running', now);
    } else {
      this.relics = [];
      if (this.phase === 'running') this.enter('podium', now);
      else this.phase = 'idle';
    }
    return true;
  }

  /** Collects relics near a player; each is replaced at a free spot so 12 stay live. */
  collect(p: Runner): { taken: Relic; relic: Relic }[] {
    if (this.phase !== 'running') return [];
    return this.relics.filter((r) => Math.hypot(r.x - p.x, r.z - p.z) < PICKUP_RADIUS).map((taken) => {
      const relic = this.spawn();
      this.relics[this.relics.indexOf(taken)] = relic;
      this.scores.set(p.id, { id: p.id, name: p.name, score: (this.scores.get(p.id)?.score ?? 0) + 1 });
      return { taken, relic };
    });
  }

  ranking(): Score[] {
    return [...this.scores.values()].sort((a, b) => b.score - a.score).slice(0, 5);
  }

  state(now: number): RushState {
    return { phase: this.phase, remainMs: this.phase === 'idle' ? 0 : Math.max(0, this.endsAt - now), relics: this.relics, scores: this.ranking() };
  }

  private enter(phase: keyof typeof RUSH_TIMINGS, now: number) {
    this.phase = phase;
    this.endsAt = now + this.timings[phase];
  }

  private spawn(): Relic {
    const free = RELIC_SPAWNS.filter(([x, z]) => !this.relics.some((r) => r.x === x && r.z === z));
    const [x, z] = free[Math.floor(Math.random() * free.length)]!;
    const id = this.nextId++;
    return { id, kind: id % RELIC_KINDS.length, x, z };
  }
}
