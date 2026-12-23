import { COURSE, MAX_RACERS, type RaceState, type Racer } from '@iter/shared';

export const RACE_TIMINGS = { lobby: 15_000, countdown: 3_000, running: 300_000, podium: 10_000, /** After the first finisher. */ grace: 30_000 };

/** idle -> lobby -> countdown -> running -> podium -> idle. Lap clocks live in Trials; this keeps the field and the order. */
export class GroupRace {
  phase: RaceState['phase'] = 'idle';
  private racers = new Map<number, Racer & { left: number }>();
  private endsAt = 0;
  private order = 'idle,0';
  private timings: typeof RACE_TIMINGS;

  constructor(timings = RACE_TIMINGS) {
    this.timings = timings;
  }

  has(id: number) { return this.racers.has(id); }
  get ids() { return [...this.racers.keys()]; }

  /** Opens a lobby, or joins the open one. */
  enter(p: { id: number; name: string }, now: number): boolean {
    if (this.phase === 'idle') this.go('lobby', now);
    if (this.phase !== 'lobby' || this.racers.has(p.id) || this.racers.size >= MAX_RACERS) return false;
    this.racers.set(p.id, { id: p.id, name: p.name, next: 0, ms: null, left: Infinity });
    return true;
  }

  quit(id: number) {
    const r = this.racers.get(id);
    if (!r || this.phase === 'podium' || r.ms !== null) return; // a finished result stands
    this.racers.delete(id);
  }

  reached(id: number, next: number) {
    const r = this.racers.get(id);
    if (r && this.phase === 'running' && r.ms === null) r.next = next;
  }

  finish(id: number, ms: number, now: number): boolean {
    const r = this.racers.get(id);
    if (!r || this.phase !== 'running' || r.ms !== null) return false;
    if (![...this.racers.values()].some((o) => o.ms !== null)) this.endsAt = Math.min(this.endsAt, now + this.timings.grace);
    Object.assign(r, { ms, next: COURSE.length });
    return true;
  }

  /** Returns true when the phase, the field or the order changed. */
  tick(now: number, where: ReadonlyMap<number, { x: number; z: number }>): boolean {
    const field = [...this.racers.values()];
    if (this.phase !== 'idle' && !field.length) this.phase = 'idle';
    else if (this.phase === 'running' && field.every((r) => r.ms !== null)) this.go('podium', now);
    else if (this.phase !== 'idle' && now >= this.endsAt) {
      if (this.phase === 'podium') {
        this.phase = 'idle';
        this.racers.clear();
      } else this.go(({ lobby: 'countdown', countdown: 'running', running: 'podium' } as const)[this.phase], now);
    }
    for (const r of field) {
      const p = where.get(r.id), g = COURSE[r.next];
      if (p && g) r.left = Math.hypot(p.x - g.x, p.z - g.z);
    }
    const order = [this.phase, Math.round(this.endsAt), ...this.ranking().map((r) => `${r.id}:${r.next}`)].join();
    const changed = order !== this.order;
    this.order = order;
    return changed;
  }

  state(now: number): RaceState {
    return { phase: this.phase, remainMs: this.phase === 'idle' ? 0 : Math.max(0, this.endsAt - now), racers: this.ranking().map(({ id, name, next, ms }) => ({ id, name, next, ms })) };
  }

  private ranking() {
    return [...this.racers.values()].sort((a, b) => (a.ms ?? Infinity) - (b.ms ?? Infinity) || b.next - a.next || a.left - b.left || a.id - b.id);
  }
  private go(phase: 'lobby' | 'countdown' | 'running' | 'podium', now: number) {
    this.phase = phase;
    this.endsAt = now + this.timings[phase];
  }
}
