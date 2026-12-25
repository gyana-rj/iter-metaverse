import { BUSES, type BusNo, type Seated, atBusDoor } from '@iter/shared';
import { type Body, bodyOf, me, remotes } from '../net.ts';
import { get, set } from '../store.ts';
import { buses, onRoad } from './state.ts';

/** The bus whose open door I stand at. */
export const doorHere = (): BusNo | undefined => (me.cleared && !me.bus && !get().woods ? BUSES.find((b) => buses[b]!.leg === 'parked' && buses[b]!.doors > 0.5 && atBusDoor(buses[b]!.pose, me.x, me.z)) : undefined);
export function heardSeats(rows: Seated[]) {
  const was = me.bus;
  for (const b of [me, ...remotes.values()] as Body[]) b.bus = undefined;
  for (const [id, bus, seat] of rows) { const b = bodyOf(id); if (b) b.bus = { bus, seat }; }
  // Sitting down: look out of the window, a little ahead.
  if (me.bus && (!was || was.seat !== me.bus.seat)) Object.assign(me, { camYaw: buses[me.bus.bus]!.pose.yaw + Math.PI + (me.bus.seat % 4 < 2 ? 1 : -1) * 0.95, camPitch: 0.06, emote: 0 });
  set({ seats: rows });
}
export const busActions = () => (me.bus ? [...(onRoad(buses[me.bus.bus]!) && !buses[me.bus.bus]!.waits ? [] : ['bus-off' as const]), 'bus-seat' as const] : doorHere() !== undefined ? ['bus-on' as const] : []);
