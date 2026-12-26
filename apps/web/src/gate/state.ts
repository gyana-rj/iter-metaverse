import { CHECK_MS, SHOW_MS, type ServerMessage } from '@iter/shared';
import type { Vector3 } from 'three';
import { bodyOf, bubble, me, remotes } from '../net.ts';
import { get, set, toast } from '../store.ts';
import { type Caller, welcome } from './guards.ts';

/** Guards talk through the same bubbles as players, under ids nobody else has. */
export const GUARD_ID = -901;
export const checkedAt = new Map<number, number>(), inAt = new Map<number, number>();
/** The right hands of the two guards at the barrier, as last drawn. */
export const guardHands: (Vector3 | undefined)[] = [];
/** The barrier guard who looks after this player. */
export const guardFor = (id: number) => Math.abs(id) % 2;
export const speak = (guard: number, text: string) => bubble(GUARD_ID - guard, text);

export function heardGate({ id, e, pass }: Extract<ServerMessage, { t: 'gate' }>) {
  const now = performance.now(), b = bodyOf(id), s = get(), mine = id === s.myId;
  if (e === 'check') checkedAt.set(id, now);
  if (b && e !== 'in') b.card = { from: now, to: now + (e === 'check' ? CHECK_MS : SHOW_MS), pass, check: e === 'check' };
  if (mine && e === 'check') speak(guardFor(id), 'One moment, let me see.');
  if (e !== 'in') return;
  inAt.set(id, now);
  set({ players: s.players.map((p) => (p.id === id ? { ...p, pass } : p)) });
  if (!mine) return;
  me.cleared = true;
  if (s.modal === 'pass') set({ modal: 'none' });
  const who = s.players.find((p) => p.id === id)!;
  if (!who.guardian) speak(guardFor(id), welcome(who.name, pass.card === 'visitor', id, who.fees));
}

/** Everyone the guards can see. */
export function callers(): Caller[] {
  const { players, myId } = get();
  return players.flatMap((p) => {
    const b = p.id === myId ? me : remotes.get(p.id);
    return b && !p.woods && b.y > -50 ? [{ id: p.id, x: b.x, z: b.z, cleared: !!p.pass, checkedAt: checkedAt.get(p.id), inAt: inAt.get(p.id), guardian: !!p.guardian }] : [];
  });
}

/** The nearest person holding up their card for others to see. */
export function shown(): number | undefined {
  const now = performance.now();
  let best = 6, who: number | undefined;
  for (const [id, r] of remotes) {
    const d = Math.hypot(r.x - me.x, r.z - me.z);
    if (r.card && !r.card.check && r.card.to > now && d < best) { best = d; who = id; }
  }
  return who;
}
export function lookAtCard() {
  const id = shown(), p = get().players.find((o) => o.id === id);
  if (p) set({ modal: 'card', person: { id: p.id, name: p.name } });
  else toast('They put the card away');
}
