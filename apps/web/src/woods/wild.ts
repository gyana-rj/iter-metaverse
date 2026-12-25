import { HUNTERS, HUNTER_MOVES, LAMPS, type HunterMove, type HunterRow, type Scare, type WildRow, mayScare } from '@iter/shared';
import { me } from '../net.ts';

/** What the woods last heard from the server about animals and scares. Read every frame, so it is not in the store. */
export interface Seen { x: number; y: number; z: number; yaw: number; mood: number; was: { x: number; y: number; z: number; at: number }; at: number }
export const beasts = new Map<number, Seen>();
/** Messages come every 200 ms; drawing this far behind always leaves one ahead to move towards. */
const BEHIND = 260;
export const watcher = { shown: false, x: 0, z: 0, yaw: 0 };
/** The werewolf or the bear, as last heard. For moves that carry the body, x and z are where the move began. */
export const hunter = { shown: false, kind: 'werewolf' as (typeof HUNTERS)[number], move: 'idle' as HunterMove, x: 0, z: 0, yaw: 0, moveAt: 0, was: { x: 0, z: 0 }, at: 0 };
/** When each thing last happened to this player, by performance.now(), and where. */
export const events = new Map<Scare, { at: number; x: number; z: number }>();
const listeners = new Set<(kind: Scare, x: number, z: number) => void>();
export const onScare = (f: (kind: Scare, x: number, z: number) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** The quiet before something, and the moment the Watcher reached you. */
export const still = { hushFrom: -1e9, hushTo: -1e9, wokenAt: -1e9 }; // long ago, but finite: the ramps below subtract them

export function heardWild(rows: WildRow[], w: [number, number, number] | null, h: HunterRow | null) {
  const now = performance.now();
  for (const [id, x, y, z, yaw, mood] of rows) {
    const b = beasts.get(id), here = b && place(b, now);
    // Far from where it was: it was away, or this is the first word of it.
    if (!b || !here || Math.hypot(x - here.x, z - here.z) > 7) beasts.set(id, { x, y, z, yaw, mood, was: { x, y, z, at: now }, at: now });
    else Object.assign(b, { x, y, z, yaw, mood, was: { ...here, at: now }, at: now });
  }
  watcher.shown = !!w;
  if (w) [watcher.x, watcher.z, watcher.yaw] = w;
  if (h) {
    const [k, move, x, z, yaw, ms] = h, kind = HUNTERS[k]!, p = Math.min(1, (now - hunter.at) / BEHIND), here = { x: hunter.was.x + (hunter.x - hunter.was.x) * p, z: hunter.was.z + (hunter.z - hunter.was.z) * p };
    const was = hunter.shown && kind === hunter.kind && Math.hypot(here.x - x, here.z - z) < 7 ? here : { x, z }, moveAt = now - ms, same = HUNTER_MOVES[move] === hunter.move && Math.abs(moveAt - hunter.moveAt) < 400;
    Object.assign(hunter, { kind, move: HUNTER_MOVES[move]!, x, z, yaw, moveAt: same ? hunter.moveAt : moveAt, was, at: now });
  }
  hunter.shown = !!h;
}
/** Where to draw an animal now. */
export function place(b: Seen, now = performance.now()) {
  const k = Math.min(1, (now - b.at) / BEHIND), { was } = b;
  return { x: was.x + (b.x - was.x) * k, y: was.y + (b.y - was.y) * k, z: was.z + (b.z - was.z) * k };
}
export function heardScare(kind: Scare, x: number, z: number) {
  // The server already asks this; a message on its way while you walk into the camp must not break the rule.
  if (!mayScare(me.x, me.z) || !mayScare(x, z)) return;
  events.set(kind, { at: performance.now(), x, z });
  for (const f of listeners) f(kind, x, z);
}
export function heardHush(ms: number) {
  const now = performance.now();
  Object.assign(still, { hushFrom: now, hushTo: now + ms + 11_000 });
}
/** Seconds since something happened, or a very long time. */
export const since = (kind: Scare) => (performance.now() - (events.get(kind)?.at ?? -Infinity)) / 1000;
const ramp = (a: number, b: number, x: number) => Math.max(0, Math.min(1, (x - a) / (b - a)));
/** 1 is the usual sound of the forest and 0 silence: gone within 3 seconds, and back over 6. */
export const calmness = (now = performance.now()) => Math.max(1 - ramp(still.hushFrom, still.hushFrom + 3000, now), ramp(still.hushTo, still.hushTo + 6000, now));
/** How bright your lantern is while something passes: down in a second, up again in two. Never quicker, so it cannot flash. */
export const dim = () => { const t = since('dim'); return 1 - 0.82 * (ramp(0, 1.1, t) - ramp(3.2, 5.4, t)); };
const lampOrder = new Map<string, number>();
export const lampKey = (x: number, z: number) => `${x} ${z}`;
/** Distant lamps go out one by one, the furthest first, and burn again after a while. */
export function lampLit(x: number, z: number) {
  const order = lampOrder.get(lampKey(x, z));
  if (order === undefined) return 1;
  const t = since('lamps') - order * 0.9;
  return 1 - (ramp(0, 0.45, t) - ramp(24, 28, t));
}
onScare((kind) => {
  if (kind !== 'lamps') return;
  const far = (l: { x: number; z: number }) => Math.hypot(l.x - me.x, l.z - me.z);
  lampOrder.clear();
  LAMPS.filter((l) => far(l) > 9 && far(l) < 75 && mayScare(l.x, l.z)).sort((a, b) => far(b) - far(a)).forEach((l, i) => lampOrder.set(lampKey(l.x, l.z), i));
});
