import { LANTERN_SPOTS, LIGHT_MS, LIGHT_REACH, type LightState, type OldLantern } from '@iter/shared';

export interface Lighter { id: number; x: number; z: number }
/** After a win the lanterns burn this long before they are moved, if people stay. */
const REST_MS = 240_000;
/** Moving less than this between two ticks counts as standing still. */
const STILL = 0.02;

/** Light the Way: five lanterns for everyone in the woods. Pure: time is passed in. */
export class LightTheWay {
  lanterns: OldLantern[] = [];
  private began = 0;
  private wonAt: number | undefined;
  private was = new Map<number, Lighter>();
  private held = new Map<number, number>(); // progress in ms, by lantern
  private met = new Set<number>();
  private told = new Map<number, string>();
  private rnd: () => number;
  constructor(rnd: () => number = Math.random) { this.rnd = rnd; }

  state(now: number): LightState { return { lanterns: this.lanterns, ms: Math.round((this.wonAt ?? now) - this.began), done: this.wonAt !== undefined }; }
  get lit() { return this.lanterns.filter((l) => l.lit).length; }

  /** `changed` when everyone needs the new state, `lit` who lit one just now, `timers` whose progress bar starts or stops, `won` when all five burn. */
  tick(now: number, dt: number, people: readonly Lighter[]) {
    const out = { changed: false, lit: [] as number[], timers: [] as { id: number; ms: number }[], won: undefined as { ms: number; group: boolean } | undefined };
    if (!people.length) {
      this.lanterns = []; // new places for the next visit
      this.was.clear();
      return out;
    }
    if (!this.lanterns.length || (this.wonAt !== undefined && now - this.wonAt > REST_MS)) {
      this.lanterns = LANTERN_SPOTS.map((spots) => ({ ...spots[Math.floor(this.rnd() * spots.length)]!, lit: false }));
      this.began = now;
      this.wonAt = undefined;
      this.met.clear();
      this.held.clear();
      this.told.clear();
      out.changed = true;
    }
    for (const p of people) this.met.add(p.id);
    const timers = new Map<number, { key: string; ms: number }>();
    if (this.wonAt === undefined) this.lanterns.forEach((l, i) => {
      if (l.lit) return;
      const by = people.filter((p) => Math.hypot(p.x - l.x, p.z - l.z) < LIGHT_REACH), still = by.filter((p) => { const q = this.was.get(p.id); return q && Math.hypot(q.x - p.x, q.z - p.z) < STILL; });
      if (!still.length) return void this.held.delete(i);
      const pace = by.length > 1 ? 2 : 1, done = (this.held.get(i) ?? 0) + dt * 1000 * pace;
      this.held.set(i, done);
      if (done < LIGHT_MS) return still.forEach((p) => timers.set(p.id, { key: `${i}/${pace}`, ms: (LIGHT_MS - done) / pace }));
      l.lit = true;
      out.changed = true;
      out.lit.push(...by.map((p) => p.id));
    });
    for (const p of people) {
      const t = timers.get(p.id);
      if (t?.key !== this.told.get(p.id)) out.timers.push({ id: p.id, ms: t ? Math.round(t.ms) : 0 });
      if (t) this.told.set(p.id, t.key);
      else this.told.delete(p.id);
      this.was.set(p.id, { id: p.id, x: p.x, z: p.z });
    }
    if (this.wonAt === undefined && this.lit === this.lanterns.length) {
      this.wonAt = now;
      out.won = { ms: Math.round(now - this.began), group: this.met.size > 1 };
    }
    return out;
  }
}
