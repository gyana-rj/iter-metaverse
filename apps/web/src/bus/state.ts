import { BUS, BUSES, BUS_TIMES, type BusNo, type BusNow, type BusPose, type BusRow, type Leg, busPath, busPose, busSigns, busesHere, driveTime, driven, fromBus, istMinute, parkedPose, seatAt } from '@iter/shared';
import { campusNow } from '../clock.ts';

export interface Drawn extends BusNow {
  /** Seconds driven, as shown; it runs after what the server said. */ t: number; leg: Leg; pose: BusPose; /** Metres driven, and metres a second. */ s: number; v: number;
  /** 0 shut, 1 open. */ doors: number; inside: boolean; engine: boolean; brake: boolean; /** Which side blinks. */ blink: -1 | 0 | 1; /** It stands because somebody is in front. */ waits: boolean;
}
const fresh = (b: BusNo): Drawn => ({ leg: 'parked', t: 0, pose: parkedPose(b), s: 0, v: 0, home: 9e9, doors: 0, inside: false, engine: false, brake: false, blink: 0, waits: false });
export const buses: Drawn[] = BUSES.map(fresh);
let heard: { rows: BusRow[]; at: number } | undefined;
export function heardBus(rows: BusRow[]) { if (rows.length) heard = { rows, at: campusNow() ?? 0 }; }

const DOOR_S = 1.3, AHEAD = 11, JUMP = 3;
/** Once a frame, before anything that rides in a bus or bumps into one. */
export function stepBuses(dt: number) {
  const now = campusNow();
  if (now === undefined || !heard) return;
  for (const b of BUSES) {
    const d = buses[b]!, [leg, t, rate] = heard.rows[b]!, road = leg === 'out' || leg === 'in', want = t + (road ? (rate * Math.max(0, now - heard.at)) / 1000 : 0);
    const signs = busSigns(b, leg, now), was = d.t;
    d.t = d.leg !== leg || Math.abs(want - d.t) > JUMP ? want : d.t + (want - d.t) * (1 - Math.exp(-9 * dt));
    if (d.leg === leg && road && rate > 0) d.t = Math.max(d.t, was); // never a jerk backwards
    d.leg = leg;
    const { s, v } = road ? driven(busPath(b, leg), d.t) : { s: 0, v: 0 }, speed = road && dt > 0 ? Math.min(v, v * Math.max(0, d.t - was) / dt) : 0;
    d.brake = road ? rate === 0 || speed < d.v - 0.02 : signs.engine;
    Object.assign(d, { s, v: speed, inside: signs.inside, engine: signs.engine, waits: road && rate === 0, pose: road ? busPose(busPath(b, leg), s) : parkedPose(b) });
    const ahead = road ? busPose(busPath(b, leg), Math.min(s + AHEAD, busPath(b, leg).length)) : d.pose, turn = Math.atan2(Math.sin(ahead.yaw - d.pose.yaw), Math.cos(ahead.yaw - d.pose.yaw));
    d.blink = road && Math.abs(turn) > 0.3 ? (turn > 0 ? 1 : -1) : signs.engine && !road ? -1 : 0; // off the verge, to the right
    d.doors = Math.max(0, Math.min(1, d.doors + (signs.doors ? dt : -dt) / DOOR_S));
    d.home = leg === 'parked' ? (istMinute(now) - BUS_TIMES.back[b]) * 60 - driveTime(busPath(b, 'in')) : 0;
    if (d.home < 0) d.home = 9e9;
  }
  busesHere.splice(0, busesHere.length, ...buses.filter((d) => d.leg !== 'gone').map((d) => d.pose));
}
/** Where someone on a seat is drawn. */
export function seatPlace({ bus, seat }: { bus: BusNo; seat: number }) {
  const { pose } = buses[bus]!, { ahead, left } = seatAt(seat);
  return { ...fromBus(pose, ahead, left), y: BUS.floor, yaw: pose.yaw };
}
/** My eyes: a little towards the aisle, so that the wall is not in them. */
export function eyeAt({ bus, seat }: { bus: BusNo; seat: number }) {
  const { pose } = buses[bus]!, { ahead, left } = seatAt(seat);
  return { ...fromBus(pose, ahead + 0.12, Math.sign(left) * Math.min(Math.abs(left), 0.68)), y: BUS.floor + 1.27 };
}
export const onRoad = (d: Drawn) => d.leg === 'out' || d.leg === 'in';
/** The bus that is close to a place and on the road. */
export const busNear = (x: number, z: number, within: number) => buses.find((d) => onRoad(d) && Math.hypot(d.pose.x - x, d.pose.z - z) < within);
