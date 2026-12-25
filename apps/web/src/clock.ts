import { type ClockState, istDay, istStart } from '@iter/shared';

/** What the server said last, and when. The device's own date is never read: it may be wrong. */
let heard: (ClockState & { at: number }) | undefined;
export function heardClock(c: ClockState, at = performance.now()) { heard = { ...c, at }; }
/** Campus time in ms since 1970, or undefined until the server has told us. */
export const campusNow = (at = performance.now()) => heard && heard.now + (at - heard.at) * heard.speed;

const DAY = 1440;
/** The hour the light shows: it runs after the real one, so a corrected clock or another choice in Settings makes the sun travel, not jump. */
export function follow(shown: number, wanted: number, dt: number): number {
  const off = ((wanted - shown + DAY * 1.5) % DAY) - DAY / 2; // the short way round midnight
  return Math.abs(off) < 0.5 ? wanted : (shown + off * (1 - Math.exp(-2.2 * dt)) + DAY) % DAY;
}
/** The moment `minute` of the campus day that `now` is in. */
export const onDay = (now: number, minute: number) => istStart(istDay(now)) + minute * 60_000;

/** Development only: `?time=13:00` and `?speed=60`, for everyone on this server. `?time=now` puts the clock right again. */
export function wantedClock(search: string): { t: 'clock'; minute?: number; speed?: number } | undefined {
  const q = new URLSearchParams(search), time = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(q.get('time') ?? ''), speed = Number(q.get('speed'));
  if (!q.has('time') && !q.has('speed')) return undefined;
  return { t: 'clock', ...(time && { minute: Number(time[1]) * 60 + Number(time[2]) }), ...(speed >= 1 && speed <= 3600 && { speed }) };
}
