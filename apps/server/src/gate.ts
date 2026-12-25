import { CHECK_MS, LET_IN_MS, atBarrier, type Pass } from '@iter/shared';

export interface Arrival { id: number; x: number; z: number; pass?: Pass | undefined; /** Reading a menu, so not stuck. */ busy: boolean }

/** The guards at the Main Gate. Everyone has their own clock, so any number can be checked at once. */
export class GateCheck {
  private checks = new Map<number, { pass: Pass; until: number }>();
  /** When people without a card were first seen waiting at the barrier. */
  private waiting = new Map<number, number>();

  /** Hands a card over. False if it cannot be looked at now. */
  show(p: Arrival, pass: Pass, now: number): boolean {
    if (p.pass || this.checks.has(p.id) || !atBarrier(p)) return false;
    this.checks.set(p.id, { pass, until: now + CHECK_MS });
    return true;
  }

  /** Who may go in now. */
  tick(now: number, players: ReadonlyMap<number, Arrival>): { id: number; pass: Pass }[] {
    const go: { id: number; pass: Pass }[] = [];
    for (const [id, { pass, until }] of this.checks) {
      if (now < until && players.has(id)) continue;
      this.checks.delete(id);
      if (players.has(id)) go.push({ id, pass });
    }
    for (const p of players.values()) {
      if (p.pass || p.busy || this.checks.has(p.id) || !atBarrier(p)) { this.waiting.delete(p.id); continue; }
      const since = this.waiting.get(p.id) ?? now;
      this.waiting.set(p.id, since);
      if (now - since >= LET_IN_MS && !go.some((g) => g.id === p.id)) go.push({ id: p.id, pass: { card: 'college' } });
    }
    for (const id of this.waiting.keys()) if (!players.has(id)) this.waiting.delete(id);
    return go;
  }
}
