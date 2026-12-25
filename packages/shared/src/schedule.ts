import { istDay, istMinute, istStart } from './progress.ts';
import type { ShopId } from './shops.ts';

/**
 * The campus day, by the clock in Asia/Kolkata and the sun over Bhubaneswar. The server owns the time (`ClockState`);
 * everything that follows it, now the light, the shops and the crowd, later buses, reads its hours from here.
 */
export interface ClockState { /** Campus time, in ms since 1970. */ now: number; /** Campus seconds in a real second: 1, except while developing. */ speed: number }

const LAT = 20.2961, LON = 85.8245, RAD = Math.PI / 180, MINUTE = 60_000;
/** Where the sun stands among the stars, good to about a hundredth of a degree: declination, and the angle west of south at Bhubaneswar. In radians. */
function sunAngles(now: number) {
  const d = now / 86_400_000 - 10_957.5, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d; // days since noon on 1 January 2000
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, tilt = (23.439 - 3.6e-7 * d) * RAD;
  const hour = (280.46062 + 360.98564737 * d + LON) * RAD - Math.atan2(Math.cos(tilt) * Math.sin(l), Math.cos(l));
  return { dec: Math.asin(Math.sin(tilt) * Math.sin(l)), hour: Math.atan2(Math.sin(hour), Math.cos(hour)) };
}
/** The way to the sun on the campus map: x east, y up, z south, one metre long. */
export function sunAt(now: number): { x: number; y: number; z: number } {
  const { dec, hour } = sunAngles(now), lat = LAT * RAD;
  return { x: -Math.cos(dec) * Math.sin(hour), y: Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(hour), z: Math.sin(lat) * Math.cos(dec) * Math.cos(hour) - Math.cos(lat) * Math.sin(dec) };
}

export type DayPart = 'night' | 'dawn' | 'morning' | 'noon' | 'afternoon' | 'golden' | 'dusk';
export interface Day { sunrise: number; noon: number; sunset: number; /** When each part of the day is at its fullest, in order. In between, one turns into the next. */ parts: readonly { part: DayPart; at: number }[] }
function makeDay(day: number): Day {
  const start = istStart(day), guess = sunAngles(start + 12 * 60 * MINUTE).hour / RAD, noon = 12 * 60 - guess * 4; // the sky turns a degree in four minutes
  const { dec } = sunAngles(start + noon * MINUTE), lat = LAT * RAD;
  const half = (Math.acos((Math.sin(-0.833 * RAD) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec))) / RAD) * 4; // the upper edge of the sun, lifted by the air
  const sunrise = noon - half, sunset = noon + half;
  return { sunrise, noon, sunset, parts: [
    { part: 'night', at: sunrise - 60 }, { part: 'dawn', at: sunrise + 12 }, { part: 'morning', at: sunrise + 120 }, { part: 'noon', at: noon },
    { part: 'afternoon', at: sunset - 130 }, { part: 'golden', at: sunset - 22 }, { part: 'dusk', at: sunset + 25 }, { part: 'night', at: sunset + 70 },
  ] };
}
let last: { day: number; plan: Day } | undefined;
/** The sun's times on a day (see istDay), in minutes after midnight. */
export function dayPlan(day: number): Day {
  if (last?.day !== day) last = { day, plan: makeDay(day) };
  return last.plan;
}

/** Which two parts of the day a minute lies between, and how far along. */
export function between({ parts }: Day, minute: number): { from: DayPart; to: DayPart; f: number } {
  const n = parts.findIndex((p) => p.at > minute);
  if (n <= 0) return { from: 'night', to: 'night', f: 0 };
  const a = parts[n - 1]!, b = parts[n]!;
  return { from: a.part, to: b.part, f: (minute - a.at) / (b.at - a.at) };
}

/** Street lamps, windows and signs: from sunset to sunrise. */
export function lampsLit(now: number): boolean {
  const { sunrise, sunset } = dayPlan(istDay(now)), m = istMinute(now);
  return m >= sunset || m < sunrise;
}

const WEEKDAYS = ['Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday']; // 1 January 1970 was a Thursday
/** Never through the device's own calendar, which may be set to another country. */
export function clockText(now: number): { day: string; time: string } {
  const m = Math.floor(istMinute(now)), h = Math.floor(m / 60);
  return { day: WEEKDAYS[istDay(now) % 7]!, time: `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'} IST` };
}

/** When each shop is open, in minutes after midnight. */
export const HOURS: Record<ShopId, readonly [from: number, to: number]> = { dahi: [9 * 60, 20 * 60], books: [9 * 60, 20 * 60], gayatri: [9 * 60, 20 * 60], momos: [16 * 60, 21 * 60] };
export const isOpen = (id: ShopId, now: number) => { const m = istMinute(now); return m >= HOURS[id][0] && m < HOURS[id][1]; };
/** "4 PM" */
export const hourText = (minute: number) => `${Math.floor(minute / 60) % 12 || 12}${minute % 60 ? `:${String(minute % 60).padStart(2, '0')}` : ''} ${minute < 720 ? 'AM' : 'PM'}`;

/**
 * How many students who are not players are out, by campus time in minutes after midnight. `people` is on High; a slower device shows a part of them, and Sundays a quarter.
 * What each kind does is in crowd.ts.
 */
export const CROWD_HOURS = [
  { from: 0, to: 6 * 60 + 30, people: 1, kind: 'late' },
  { from: 6 * 60 + 30, to: 8 * 60 + 30, people: 8, kind: 'stroll' },
  { from: 8 * 60 + 30, to: 9 * 60 + 15, people: 42, kind: 'arrive' },
  { from: 9 * 60 + 15, to: 12 * 60 + 55, people: 13, kind: 'class' },
  { from: 12 * 60 + 55, to: 14 * 60, people: 82, kind: 'lunch' },
  { from: 14 * 60, to: 17 * 60, people: 13, kind: 'class' },
  { from: 17 * 60, to: 18 * 60 + 30, people: 37, kind: 'evening' },
  { from: 18 * 60 + 30, to: 21 * 60, people: 16, kind: 'stroll' },
  { from: 21 * 60, to: 24 * 60, people: 2, kind: 'late' },
] as const;
