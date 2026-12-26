import { COURSE, GHOST_STEP, SCOOTER, atStart, inGate, type GhostPoint, type LapRecord } from '@iter/shared';

const MAX_LAP_MS = 300_000;
/** Allowed distance is top speed plus this share, with some metres in hand for network bursts. */
const SPEED_SLACK = 1.25, SLACK_METRES = 20;

interface Run { startAt: number | null; race: boolean; x: number; z: number; ridden: number; splits: number[]; ghost: GhostPoint[] }
export type TrialEvent =
  | { e: 'start' }
  | { e: 'gate'; next: number; ms: number }
  | { e: 'finish'; ms: number; record: boolean }
  | { e: 'void'; reason: string };

const round = (n: number) => Math.round(n * 100) / 100;

/** Times laps from positions the server has accepted. The clock runs from leaving the start gate to reaching it again. */
export class Trials {
  record: LapRecord | null = null;
  private runs = new Map<number, Run>();

  move(p: { id: number; name: string; x: number; z: number; yaw: number }, now: number, counts = true): TrialEvent | null {
    const run = this.runs.get(p.id), here = atStart(p.x, p.z);
    if (!run) {
      if (here) this.arm(p.id, p);
      return null;
    }
    const step = Math.hypot(p.x - run.x, p.z - run.z);
    run.x = p.x;
    run.z = p.z;
    if (run.startAt === null) {
      if (step > SLACK_METRES) this.runs.delete(p.id);
      else if (!here) {
        run.startAt = now;
        return { e: 'start' };
      }
      return null;
    }
    const ms = now - run.startAt;
    run.ridden += step;
    if (step > SLACK_METRES || run.ridden > (ms / 1000) * SCOOTER.road * SPEED_SLACK + SLACK_METRES) return this.void(p.id, 'That was faster than a scooter can go');
    if (ms > MAX_LAP_MS) return this.void(p.id, 'Lap timed out');
    if (ms >= run.ghost.length * GHOST_STEP * 1000) run.ghost.push([round(p.x), round(p.z), round(p.yaw)]);

    const next = run.splits.length;
    if (!next && here && !run.race) {
      this.arm(p.id, p); // turned back before the first gate: start over
      return null;
    }
    if (!inGate(COURSE[next]!, p.x, p.z)) return null;
    run.splits.push(Math.round(ms));
    if (next < COURSE.length - 1) return { e: 'gate', next: next + 1, ms: Math.round(ms) };
    this.arm(p.id, p);
    return { e: 'finish', ms: Math.round(ms), record: counts && this.offer({ name: p.name, ms: Math.round(ms), ghost: run.ghost }) };
  }

  /** A group race starts everyone's clock together. */
  begin(p: { id: number; x: number; z: number }, now: number) {
    this.arm(p.id, p);
    Object.assign(this.runs.get(p.id)!, { startAt: now, race: true });
  }

  /** Getting off, teleporting or leaving. True when a lap was lost. */
  cancel(id: number): boolean {
    const run = this.runs.get(id);
    this.runs.delete(id);
    return !!run && run.startAt !== null;
  }

  /** Riders with a lap under way. */
  get riding() { return [...this.runs].filter(([, r]) => r.startAt !== null).map(([id]) => id); }

  offer(lap: LapRecord): boolean {
    if (this.record && lap.ms >= this.record.ms) return false;
    this.record = lap;
    return true;
  }

  private arm(id: number, { x, z }: { x: number; z: number }) {
    this.runs.set(id, { startAt: null, race: false, x, z, ridden: 0, splits: [], ghost: [] });
  }
  private void(id: number, reason: string): TrialEvent {
    this.runs.delete(id);
    return { e: 'void', reason };
  }
}
