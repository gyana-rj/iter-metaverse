import { createHash, timingSafeEqual } from 'node:crypto';
import type { Report } from '@iter/shared';
import { loadList, saveList } from './listFile.ts';

export const BAN_MS = 24 * 3_600_000;
export const MAX_REPORTS = 200;
/** Chat lines kept with a report. */
export const REPORT_LINES = 20;

/** Hashing first makes both sides the same length, so neither the answer nor the time it takes says how close a guess was. */
export function keyMatches(given: string, key: string | undefined): boolean {
  if (!key) return false;
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(given), hash(key));
}

interface Ban { key: string; until: number }
const isBan = (x: unknown): x is Ban => {
  const b = x as Partial<Ban> | null;
  return !!b && typeof b.key === 'string' && typeof b.until === 'number';
};
/** `about` is the reported player's `who` (see index.ts). It never leaves the server. */
type Filed = Report & { about: string };
const isFiled = (x: unknown): x is Filed => {
  const r = x as Partial<Filed> | null;
  return !!r && [r.id, r.playerId, r.at].every(Number.isInteger) && [r.about, r.name, r.by].every((s) => typeof s === 'string')
    && Array.isArray(r.chat) && r.chat.every((l) => typeof l?.name === 'string' && typeof l.text === 'string');
};

/** Bans, mutes and reports for the whole server. People are known by `who`: their hashed token, or `#id` for a client that sent none. */
export class Moderation {
  /** Muted for everyone. shortcut: forgotten on a restart, save it like the bans if mutes ever need to outlive one. */
  silenced = new Set<string>();
  /** Out of voice chat until then. shortcut: forgotten on a restart, like the mutes above. */
  private voiceBars = new Map<string, number>();
  private bans: Ban[];
  private reports: Filed[];
  /** Who each person has muted for themselves. */
  private ignored = new Map<string, Set<string>>();
  private bansFile: string | undefined;
  private reportsFile: string | undefined;
  constructor(bansFile?: string, reportsFile?: string) {
    this.bansFile = bansFile;
    this.reportsFile = reportsFile;
    this.bans = bansFile ? loadList(bansFile, isBan) : [];
    this.reports = reportsFile ? loadList(reportsFile, isFiled).slice(0, MAX_REPORTS) : [];
  }

  /** The highest id in use, so new players never share one with an old report. */
  get lastId() { return Math.max(0, ...this.reports.flatMap((r) => [r.id, r.playerId])); }

  ban(who: string, now: number) {
    this.bans = [...this.bans.filter((b) => b.key !== who && b.until > now), { key: who, until: now + BAN_MS }];
    if (this.bansFile) saveList(this.bansFile, this.bans);
  }
  barVoice(who: string, until: number) { this.voiceBars.set(who, until); }
  voiceBarred(who: string, now: number) {
    for (const [k, until] of this.voiceBars) if (until <= now) this.voiceBars.delete(k);
    return this.voiceBars.has(who);
  }
  banned(who: string, now: number) { return this.bans.some((b) => b.key === who && b.until > now); }

  /** Reporting the same person again replaces your earlier report. */
  file(report: Report, about: string, byWho: string) {
    const by = `${byWho}>${about}`;
    this.reports = [{ ...report, about }, ...this.reports.filter((r) => this.filedBy.get(r.id) !== by)].slice(0, MAX_REPORTS);
    this.filedBy.set(report.id, by);
    for (const id of this.filedBy.keys()) if (!this.reports.some((r) => r.id === id)) this.filedBy.delete(id);
    if (this.reportsFile) saveList(this.reportsFile, this.reports);
  }
  private filedBy = new Map<number, string>();
  /** For admins only. */
  list(): Report[] { return this.reports.map(({ about: _, ...r }) => r); }
  /** Lets an admin act on someone who was reported and has already left. */
  reported(playerId: number) { return this.reports.find((r) => r.playerId === playerId)?.about; }

  ignore(who: string, other: string, on: boolean) {
    const set = this.ignored.get(who) ?? new Set();
    if (on && set.size < 500) set.add(other);
    if (!on) set.delete(other);
    if (set.size) this.ignored.set(who, set); else this.ignored.delete(who);
  }
  /** For people without a key, who can never be recognised again. */
  forget(who: string) { this.ignored.delete(who); this.silenced.delete(who); }
  ignores(who: string, other: string) { return !!this.ignored.get(who)?.has(other); }
}
