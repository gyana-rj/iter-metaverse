import { type Danger, type Power, type ServerMessage } from '@iter/shared';
import { sfx } from '../audio.ts';
import { bodyOf, me, send } from '../net.ts';
import { banner, get, set, toast } from '../store.ts';

/** What the scene draws, by performance.now(). Read every frame, so not in the store. */
export const shows = { strike: { at: -Infinity, x: 0, z: 0 }, fireworks: { at: -Infinity, seed: 0 } };
const GOLD = '#ffd76a';

/** The server's own rule, so that the bar and the stride never promise what it would refuse. */
export function powersOn(s = get()) {
  const { phase } = s.rush;
  return !!s.owner?.look && !s.lap && !s.futsal.slots.some((p) => p.id === s.myId) && !s.race.racers.some((r) => r.id === s.myId) && (s.woods || (phase !== 'countdown' && phase !== 'running'));
}
export const readyIn = (p: Power, now = performance.now()) => Math.max(0, (get().powers?.at[p] ?? 0) - now);
/** Whoever needs help most: first those who are pinned, then the nearest. */
export const byNeed = (list: readonly Danger[]) => [...list].sort((a, b) => Number(!a.pinned) - Number(!b.pinned) || Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));

export function use(act: Exclude<Power, 'say'> | 'momos') {
  if (!powersOn()) return;
  const id = act === 'go' ? byNeed(get().danger)[0]?.id : undefined;
  if (act === 'go' && id === undefined) return;
  send({ t: 'power', act, ...(id !== undefined && { id }) });
}
export const goTo = (id: number) => send({ t: 'power', act: 'go', id });
export function answer(yes: boolean) {
  send({ t: 'invited', yes });
  set({ invite: null });
}

const nameOf = (id: number) => get().players.find((p) => p.id === id)?.name ?? 'Someone';
type Heard = Extract<ServerMessage, { t: 'powers' | 'danger' | 'strike' | 'glow' | 'pinned' | 'saved' | 'announce' | 'invite' | 'fireworks' }>;
export function heardGuardian(m: Heard) {
  const now = performance.now(), s = get();
  switch (m.t) {
    case 'powers':
      return set({ powers: { at: Object.fromEntries(Object.entries(m.ready).map(([p, ms]) => [p, now + ms])) as Record<Power, number>, saved: m.saved, momos: m.momos } });
    case 'danger':
      if (m.list.some((d) => !s.danger.some((o) => o.id === d.id && !o.pinned === !d.pinned))) sfx.gate();
      return set({ danger: m.list });
    case 'strike': {
      const b = bodyOf(m.id);
      if (b) b.strikeAt = now;
      shows.strike = { at: now, x: m.x, z: m.z };
      return sfx.strike();
    }
    case 'glow': {
      const b = bodyOf(m.id);
      if (b) b.glowUntil = now + m.ms;
      return;
    }
    case 'pinned': {
      const b = bodyOf(m.id);
      if (b) b.pinnedUntil = now + m.ms;
      if (b === me && m.ms) banner('Hold on. The Guardian is near.', GOLD);
      return;
    }
    case 'saved': {
      const them = bodyOf(m.id), by = bodyOf(m.by);
      if (them) them.pinnedUntil = 0;
      if (by && m.up) by.helpAt = now;
      if (them === me) { banner('The Guardian saved you', GOLD); sfx.level(); }
      if (by === me) { toast(`You saved ${nameOf(m.id)}`); sfx.level(); }
      return;
    }
    case 'announce': {
      const line = { name: m.name, text: m.text };
      set({ announce: line });
      sfx.message();
      setTimeout(() => { if (get().announce === line) set({ announce: null }); }, 7000 + m.text.length * 55);
      return;
    }
    case 'invite': {
      if (s.players.some((p) => p.guardian && s.muteList.includes(p.id))) return;
      const invite = { name: m.name, woods: m.woods, until: now + m.ms };
      set({ invite });
      sfx.message();
      setTimeout(() => { if (get().invite === invite) set({ invite: null }); }, m.ms);
      return;
    }
    case 'fireworks':
      shows.fireworks = { at: now, seed: m.seed };
  }
}

/** Holding E for half a second lights the circle, but only where E does nothing else. */
const HOLD = 500;
let timer = 0;
export function guardianKey(code: string, down: boolean, taken: boolean) {
  if (code === 'KeyE') {
    clearTimeout(timer);
    if (down && !taken && get().woods) timer = window.setTimeout(() => use('light'), HOLD);
  } else if (down && code === 'KeyQ' && get().woods) use('strike');
  else if (down && code === 'KeyT') use('go');
}
