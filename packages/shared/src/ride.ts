import { PROPS, ROADS, SCOOTER_BAY, type Vec2 } from './campusLayout.ts';
import { moveWithCollision } from './collision.ts';
import { atStart } from './course.ts';
import { onPitch } from './pitch.ts';

/** Metres and seconds. `road` and `grass` are top speeds. */
export const SCOOTER = { road: 16, grass: 7, accel: 7, brake: 14, roll: 1.5, reverse: 3, turn: 2.8, reach: 2.5 };

export function lineDistance(x: number, z: number, line: readonly Vec2[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

export const onRoad = (x: number, z: number, margin = 0) => ROADS.some((r) => lineDistance(x, z, r.points) < r.width / 2 + margin);

/** Somewhere you can pick up a scooter: beside a parked one, in the EV bay, or at the race start, which lends them. */
export function canMount(x: number, z: number): boolean {
  const b = SCOOTER_BAY;
  return !onPitch(x, z) && (atStart(x, z) || (Math.abs(x - b.x) < b.w / 2 + 1 && Math.abs(z - b.z) < b.d / 2 + 1)
    || PROPS.scooters.some((s) => Math.hypot(s[0] - x, s[1] - z) < SCOOTER.reach));
}

export interface Rider { x: number; y: number; z: number; yaw: number; speed: number }

/** One frame of riding. `throttle` and `steer` run from -1 to 1 (steer 1 is right). Mutates `p`. */
export function drive(p: Rider, throttle: number, steer: number, dt: number): void {
  const top = onRoad(p.x, p.z, 0.3) ? SCOOTER.road : SCOOTER.grass;
  let v = p.speed;
  if (v > top) v = Math.max(top, v - SCOOTER.brake * dt);
  else if (throttle > 0) v = Math.min(top, v + (v < 0 ? SCOOTER.brake : SCOOTER.accel) * throttle * dt);
  else if (throttle < 0) v = Math.max(-SCOOTER.reverse, v + (v > 0 ? SCOOTER.brake : SCOOTER.accel) * throttle * dt);
  else v -= Math.sign(v) * Math.min(Math.abs(v), SCOOTER.roll * dt);
  // Tight at walking pace, wide at top speed, and none at all when standing still.
  p.yaw -= steer * SCOOTER.turn * Math.max(-1, Math.min(1, v / 4)) * dt / (1 + Math.abs(v) / 14);

  const { x, z } = p, sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  moveWithCollision(p, sin * v * dt, cos * v * dt);
  if (onPitch(p.x, p.z) && !onPitch(x, z)) {
    Object.assign(p, { x, z });
    v = 0;
  }
  // A wall takes away whatever speed was pointing into it.
  const made = dt > 0 ? ((p.x - x) * sin + (p.z - z) * cos) / dt : v;
  p.speed = Math.abs(made) < Math.abs(v) * 0.98 ? made * 0.9 : v;
}
