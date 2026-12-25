import { createHmac, randomBytes } from 'node:crypto';
import { VOICE_MAX, type IceServer, type Signal } from '@iter/shared';

/** `urls` such as turn:turn.example.org:3478, and the secret shared with the TURN server. The secret never leaves this process. */
export interface Turn { urls: string[]; secret: string }
export const TURN_TTL_S = 3600;
export const VOICE_BAR_MS = 600_000;
/** This many different people have to report someone. */
const REPORTERS = 3;

/** Short-lived TURN credentials, the way coturn's `use-auth-secret` checks them. The name holds only when they end and a random part, nothing about the player. */
export function turnServer({ urls, secret }: Turn, now: number): IceServer {
  const username = `${Math.floor(now / 1000) + TURN_TTL_S}:${randomBytes(6).toString('hex')}`;
  return { urls, username, credential: createHmac('sha1', secret).update(username).digest('base64') };
}
/** Takes out every address that is not a relay's, in case a changed client sends its own or tries to learn others'. */
export function relayOnly({ sdp, ice }: Signal): Signal {
  const relay = (c: string) => / typ relay /.test(`${c} `);
  return {
    ...(sdp && { sdp: { ...sdp, sdp: sdp.sdp.split(/(?<=\n)/).filter((l) => !l.startsWith('a=candidate') || relay(l)).join('') } }),
    ...(ice && { ice: ice.filter((c) => relay(c.candidate)) }),
  };
}

/** Who is in the voice chat of one room, and who may be. People are ids here and `who` for reports, which outlive a reconnection. Time is passed in. */
export class Voice {
  readonly ids: number[] = [];
  /** Everyone who was in voice since it was last empty. Only they can have heard something to report. */
  private session = new Set<string>();
  private reports = new Map<string, Set<string>>();

  /** True if they are in, or were already. */
  join(id: number, who: string): boolean {
    if (!this.ids.includes(id)) {
      if (this.ids.length >= VOICE_MAX) return false;
      this.ids.push(id);
    }
    this.session.add(who);
    return true;
  }
  /** True if they were in. */
  leave(id: number): boolean {
    const i = this.ids.indexOf(id);
    if (i < 0) return false;
    this.ids.splice(i, 1);
    if (!this.ids.length) { this.session.clear(); this.reports.clear(); }
    return true;
  }
  /** Whether a signalling message may go from one to the other. */
  joins(a: number, b: number) { return a !== b && this.ids.includes(a) && this.ids.includes(b); }
  /** True when this report is the one that takes them out of voice. */
  report(about: string, by: string): boolean {
    if (about === by || !this.session.has(about) || !this.session.has(by)) return false;
    const from = this.reports.get(about) ?? new Set();
    this.reports.set(about, from.add(by));
    if (from.size < REPORTERS) return false;
    this.reports.delete(about);
    return true;
  }
}
