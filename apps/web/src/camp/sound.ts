import { CAMP, SPEAKER } from '@iter/shared';
import * as THREE from 'three';
import { audioContext, channel, speakers } from '../audio.ts';
import { type Channel, musicReach } from '../levels.ts';
import { get } from '../store.ts';
import { chord, track } from './music.ts';
import { still } from '../woods/wild.ts';
import { fire, partyMs } from './state.ts';

/** Six seconds of a wood fire that loop without a seam: a soft breath with pops and snaps over it. */
function crackle(ctx: AudioContext) {
  const rate = ctx.sampleRate, n = rate * 6, b = ctx.createBuffer(1, n, rate), d = b.getChannelData(0);
  let low = 0, lower = 0;
  for (let i = 0; i < n; i++) {
    low += (Math.random() * 2 - 1 - low) * 0.045;
    lower += (low - lower) * 0.05;
    // The breath swells twice a loop, and starts and ends at the same strength.
    d[i] = (low * 0.3 + lower * 1.1) * (0.75 + 0.25 * Math.sin((i / n) * Math.PI * 4));
  }
  for (let k = 0; k < 130; k++) {
    const at = Math.floor(Math.random() * n), loud = Math.random() ** 4 * 0.6 + 0.04, long = rate * (0.0015 + Math.random() * 0.006), soft = 0.25 + Math.random() * 0.6;
    let v = 0;
    for (let j = 0; j < long * 6; j++) { v += (Math.random() * 2 - 1 - v) * soft; d[(at + j) % n]! += v * loud * Math.exp(-j / long); }
  }
  return b;
}

let out: GainNode | undefined, fireGain: GainNode | undefined, musicGain: GainNode | undefined;
/** While someone speaks, the fire and the music step back. */
export const duck = { on: false };
let playing: { key: string; source?: AudioBufferSourceNode } = { key: '' };
const channels = new Map<Channel, GainNode>();
/** Every sound of the camp and the woods goes through here, by the slider it belongs to. */
export function bus(ctx: AudioContext, c: Channel) {
  if (!out) { out = ctx.createGain(); out.gain.value = 0; out.connect(speakers(ctx)); }
  const g = channels.get(c) ?? channel(ctx, c, out);
  channels.set(c, g);
  return g;
}
/** Up to full over three seconds, from wherever it is now. */
export function rise({ gain }: GainNode, now: number) { hold(gain, now); gain.linearRampToValueAtTime(1, now + 3); }
/** Stops a change that is under way, without a jump. */
function hold(p: AudioParam, now: number) { const v = p.value; p.cancelScheduledValues(now); p.setValueAtTime(v, now); }
/** Whether the woods can be heard, or are on their way up. */
let open = false;
export const place = (ctx: AudioContext, x: number, y: number, z: number, to: AudioNode, refDistance = 2.2) => {
  const p = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'exponential', refDistance, rolloffFactor: 1.5, positionX: x, positionY: y, positionZ: z });
  p.connect(to);
  return p;
};

const ahead = new THREE.Vector3();
/** Once a frame while in the woods: ears where the camera is, the fire as loud as it burns, and the music from the speaker. */
export function listen(camera: THREE.Camera) {
  const ctx = audioContext();
  if (!ctx) return;
  const { listener: l } = ctx, now = ctx.currentTime, { x, y, z } = camera.position, s = get();
  camera.getWorldDirection(ahead);
  if (l.positionX) {
    l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
    l.forwardX.value = ahead.x; l.forwardY.value = ahead.y; l.forwardZ.value = ahead.z;
  } else { l.setPosition(x, y, z); l.setOrientation(ahead.x, ahead.y, ahead.z, 0, 1, 0); } // Firefox
  if (!fireGain) {
    fireGain = ctx.createGain();
    musicGain = ctx.createGain();
    fireGain.gain.value = musicGain.gain.value = 0;
    const source = ctx.createBufferSource();
    source.buffer = crackle(ctx);
    source.loop = true;
    source.connect(fireGain).connect(place(ctx, CAMP.x, CAMP.y + 0.4, CAMP.z, bus(ctx, 'ambience')));
    source.start();
    musicGain.connect(place(ctx, SPEAKER.x, CAMP.y + 0.6, SPEAKER.z, bus(ctx, 'ambience'), 4));
  }
  const quiet = duck.on ? 0.3 : 1;
  fireGain.gain.setTargetAtTime((0.35 + 0.75 * fire.power.value) * quiet, now, 0.3);
  musicGain!.gain.setTargetAtTime((s.camp.story ? 0.036 : 0.45) * quiet * musicReach(Math.hypot(x - CAMP.x, z - CAMP.z)), now, duck.on ? 0.15 : 0.8);
  if (s.muted || !s.woods || performance.now() - still.wokenAt < 4000) hush();
  else if (!open) { open = true; rise(out!, now); }
  const { party } = s.camp, key = party ? `${party.track} ${Math.round((performance.now() - partyMs()) / 500)}` : '';
  if (key !== playing.key && !sameSong(key, playing.key)) void play(ctx, key, party?.track);
}
/** Each message gives the start again, give or take the journey here: that is not a new song. */
const sameSong = (a: string, b: string) => { const [p, q] = [a.split(' '), b.split(' ')]; return a !== '' && b !== '' && p[0] === q[0] && Math.abs(Number(p[1]) - Number(q[1])) < 3; };
async function play(ctx: AudioContext, key: string, n: number | undefined) {
  playing.source?.stop(ctx.currentTime + 0.05);
  const mine = (playing = { key } as typeof playing);
  if (n === undefined) return;
  const buffer = await track(ctx, n), ms = partyMs();
  if (playing !== mine || ms < 0) return; // it changed while this was being written
  const source = (mine.source = ctx.createBufferSource());
  source.buffer = buffer;
  source.loop = true;
  source.connect(musicGain!);
  source.start(0, (ms / 1000) % buffer.duration);
}

/** Leaving the woods. */
export function hush() {
  const ctx = audioContext();
  if (!ctx || !out || !open) return;
  open = false;
  hold(out.gain, ctx.currentTime);
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
}

type At = { x: number; y: number; z: number };
const strings = new WeakMap<object, GainNode>();
/** A strum cuts off that player's last one, as a hand on the strings would. */
export function strum(at: At, n: number) {
  const ctx = audioContext();
  if (!ctx) return;
  const source = ctx.createBufferSource(), g = ctx.createGain();
  strings.get(at)?.gain.setTargetAtTime(0, ctx.currentTime, 0.04);
  strings.set(at, g);
  g.gain.value = 0.8;
  source.buffer = chord(ctx, n);
  source.connect(g).connect(place(ctx, at.x, at.y + 0.8, at.z, bus(ctx, 'effects'), 3));
  source.start();
}
export function clink(at: At) {
  const ctx = audioContext();
  if (!ctx) return;
  const to = place(ctx, at.x, at.y + 1.3, at.z, bus(ctx, 'effects'), 3), now = ctx.currentTime;
  for (const [f, vol, long] of [[2870, 0.12, 0.5], [4390, 0.07, 0.35], [6120, 0.04, 0.2]] as const) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + long);
    o.connect(g).connect(to);
    o.start();
    o.stop(now + long);
  }
}
export function clap(at: At) {
  const ctx = audioContext();
  if (!ctx) return;
  const n = Math.round(ctx.sampleRate * 1.3), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let k = 0; k < 6; k++) { const from = Math.floor(ctx.sampleRate * (k * 0.19 + Math.random() * 0.02)); let v = 0; for (let i = 0; i < 1800 && from + i < n; i++) { v += (Math.random() * 2 - 1 - v) * 0.4; d[from + i]! += v * 0.5 * Math.exp(-i / 260); } }
  const source = ctx.createBufferSource();
  source.buffer = b;
  source.connect(place(ctx, at.x, at.y + 1, at.z, bus(ctx, 'effects'), 3));
  source.start();
}
