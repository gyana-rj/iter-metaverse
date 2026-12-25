import { HALL, fromHall, inFeeHall, moveWithCollision, placeAt, toHall } from '@iter/shared';
import { me } from '../net.ts';
import { myPlace, walk } from './state.ts';
import { route } from './walk.ts';

const PACE = 3.2, KEEP = 1.6;
/** Walks me to my place in the line and forward as it moves. Steering takes over; let go close by and I step back into line. True while walking. */
export function selfWalk(dt: number, steering: boolean): boolean {
  const at = myPlace();
  if (!at || !inFeeHall(me.x, me.z)) return false;
  if (steering) { walk.on = false; return false; }
  const here = toHall(me.x, me.z), end = placeAt(at.lane, at.n), away = Math.hypot(end.u - here.u, end.v - here.v);
  if (away < 0.08) { walk.on = false; return false; }
  if (!walk.on && away > KEEP) return false;
  const to = route(here, end), du = to.u - here.u, dv = to.v - here.v, d = Math.hypot(du, dv), k = Math.min(1, (PACE * dt) / d), next = fromHall(here.u + du * k, here.v + dv * k);
  moveWithCollision(me, next.x - me.x, next.z - me.z);
  me.yaw = away < 0.3 ? HALL.yaw + Math.PI : HALL.yaw + Math.atan2(du, -dv);
  return true;
}
