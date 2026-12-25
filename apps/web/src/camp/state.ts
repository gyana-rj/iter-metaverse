import { CAMP, FIRE_BURNS_MS, SEATS, TRACKS, atCamp } from '@iter/shared';
import { type Body, me, remotes } from '../net.ts';
import { get } from '../store.ts';
import { music } from './sit.ts';

/** How long ago the camp's state left the server. */
const since = (now = performance.now()) => now - get().camp.heard;
/** Milliseconds the music has been playing, or -1. The same for everybody. */
export const partyMs = (now?: number) => { const { party } = get().camp; return party ? party.ms + since(now) : -1; };
/** Beats since the music began. */
export const beat = (now?: number) => { const { party } = get().camp; return party ? (partyMs(now) / 60_000) * TRACKS[party.track]!.bpm : 0; };
/** How long this marshmallow has been cooking. */
export const cooked = (b: Body, now?: number) => (b.item ? b.item.cook + (b.item.over ? since(now) : 0) : 0);
export const photoIn = (now?: number) => { const { photo } = get().camp; return photo ? photo - since(now) : 0; };

/** Where the group photo is taken from: beside the trail, where nothing stands in the way. */
export const LENS = { x: CAMP.x - 3.5, y: CAMP.y + 2.35, z: CAMP.z - 3.5 };

const bodyOf = (id: number) => (id === get().myId ? me : remotes.get(id));
/** What everyone at the camp looks at: the camera, whoever tells a story, or whoever spoke last. */
export function focus(id: number): { x: number; z: number; y?: number } | undefined {
  const s = get();
  if (s.camp.photo) return LENS;
  if (s.camp.story && s.camp.story !== id) return bodyOf(s.camp.story);
  const voice = s.voice.speaking.find((v) => v !== id);
  if (voice) return bodyOf(voice);
  let last = 0, who: Body | undefined;
  for (const [key, b] of Object.entries(s.bubbles)) if (Number(key) !== id && b.key > last) { const o = bodyOf(Number(key)); if (o && atCamp(o)) { last = b.key; who = o; } }
  return who;
}
/** People on the next seats, both ways. */
export function beside(seat: number) { const { seats } = get().camp; return [1, -1].map((d) => seats[(seat + d + SEATS.length) % SEATS.length]!).filter(Boolean); }

/** 0 is red embers and 1 a full fire. Moved once a frame by Firelight. */
export const fire = { power: { value: 1 }, light: 1 };
/** The string lights: how much they are lit, and how far into their party colours. */
export const strings = { lit: { value: 0 }, party: { value: 0 } };
export const fuelNow = () => { const { fuel, heard } = get().camp; return Math.max(0, fuel - (performance.now() - heard) / FIRE_BURNS_MS); };
/** `night` is 0 by day and 1 in the evening. */
export function burn(dt: number, t: number, night: number) {
  music.beat = beat();
  // Falls slowly at first: a half burnt fire is still a good fire. By day it is kept small.
  // During a story it drops low by itself.
  const want = Math.pow(fuelNow(), 0.6) * (get().camp.story ? 0.3 : 1) * (0.62 + 0.38 * night);
  const party = get().camp.party ? 1 : 0;
  strings.party.value += (party - strings.party.value) * (1 - Math.exp(-1.5 * dt));
  strings.lit.value = Math.max(night, strings.party.value * 0.8);
  fire.power.value += (want - fire.power.value) * (1 - Math.exp(-1.2 * dt));
  // Slow waves only, far below three a second and never more than a tenth.
  fire.light = (0.16 + 0.84 * fire.power.value) * (1 + 0.05 * Math.sin(t * 5.1) * Math.sin(t * 2.3) + 0.035 * Math.sin(t * 8.3 + 1.7 * Math.sin(t * 1.1)));
}
