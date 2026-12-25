import { BEASTS, MOOD, STREAM, inWoods, mayScare, waterLevel, woodsHeight } from '@iter/shared';
import * as THREE from 'three';
import { audioContext } from '../audio.ts';
import { bus, place, rise } from '../camp/sound.ts';
import { me } from '../net.ts';
import { get } from '../store.ts';
import { air } from './air.ts';
import { LAYERS, type Layer, SOUNDS, type Sound } from './synth.ts';
import type { Order } from './synthWorker.ts';
import { beasts, calmness, hunter, onScare, watcher } from './wild.ts';

/** Half the usual rate: nothing here needs more, and it takes half as long to make. */
const RATE = 24_000;
/** Loudness of each sound, and how many metres away it still has it. */
const LOUD: Record<Sound, readonly [gain: number, reach: number]> = {
  twig: [1.17, 3], step: [0.33, 2.4], knock: [0.52, 6], call: [0.39, 15], bell: [0.39, 16], breath: [0.33, 1], creak: [0.26, 6], birds: [0.49, 7], pass: [0.49, 6], hoot: [0.33, 11], bark: [0.46, 9], squeak: [0.2, 5], flame: [0.72, 4], whistle: [0.59, 5], howl: [0.62, 20], growl: [0.5, 5], roar: [0.7, 8],
};
const BED: Record<Layer, number> = { wind: 0.09, insects: 0.04, water: 0.2, hum: 0.07 };

let worker: Worker | undefined, orders = 0;
const waiting = new Map<number, (d: Float32Array<ArrayBuffer>) => void>();
/** Has a sound made by the worker. */
function make(ctx: AudioContext, name: Sound | Layer, gaps: readonly number[] = []): Promise<AudioBuffer> {
  if (!worker) {
    worker = new Worker(new URL('./synthWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, made } }: MessageEvent<{ id: number; made: Float32Array<ArrayBuffer> }>) => { waiting.get(id)?.(made); waiting.delete(id); };
  }
  const id = ++orders;
  worker.postMessage({ id, name, rate: RATE, gaps } satisfies Order);
  return new Promise((done) => waiting.set(id, (d) => { const b = ctx.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); done(b); }));
}
/** Recordings from public/audio/woods/ by the sound they replace: twig.mp3, or twig-1.mp3 and twig-2.mp3 to vary it. */
const recorded = new Map<string, AudioBuffer[]>();
async function loadRecorded(ctx: AudioContext) {
  await Promise.all(__WOODS_AUDIO__.map(async (file) => {
    const name = /^[a-z]+/.exec(file)?.[0];
    if (!name || !(name in LOUD || name in LAYERS)) return;
    try {
      const got = await fetch(`${import.meta.env.BASE_URL}audio/woods/${file}`), b = await ctx.decodeAudioData(await got.arrayBuffer());
      recorded.set(name, [...(recorded.get(name) ?? []), b]);
    } catch { /* the made one is used instead */ }
  }));
}
/** One of each sound is always made in advance, and never played twice. */
const ready = new Map<Sound, Promise<AudioBuffer>>();
async function take(ctx: AudioContext, name: Exclude<Sound, 'whistle'>) {
  const own = recorded.get(name);
  if (own) return own[Math.floor(Math.random() * own.length)]!;
  const b = ready.get(name) ?? make(ctx, name);
  ready.set(name, make(ctx, name));
  return b;
}

type Spot = { x: number; y: number; z: number };
export const ground = (x: number, z: number, up = 0.2): Spot => ({ x, y: woodsHeight(x, z) + up, z });
/** Plays one sound at a place, in 3D. */
export function play(name: Sound, at: Spot, { after = 0, loud = 1, gaps = [0.5, 0.5, 0.5] }: { after?: number; loud?: number; gaps?: readonly number[] } = {}) {
  const ctx = audioContext();
  if (!ctx) return undefined;
  const source = ctx.createBufferSource(), g = ctx.createGain(), [gain, reach] = LOUD[name], p = place(ctx, at.x, at.y, at.z, bus(ctx, 'effects'), reach);
  p.panningModel = 'HRTF';
  source.playbackRate.value = 0.96 + Math.random() * 0.08;
  g.gain.value = gain * loud;
  source.connect(g).connect(p);
  source.onended = () => p.disconnect();
  const from = ctx.currentTime + after;
  void Promise.resolve(name === 'whistle' ? recorded.get(name)?.[0] ?? make(ctx, name, gaps) : take(ctx, name)).then((b) => { source.buffer = b; source.start(Math.max(from, ctx.currentTime)); });
  return p;
}
/** Right beside one ear, wherever you turn. */
function atEar(name: Exclude<Sound, 'whistle'>, side: number) {
  const ctx = audioContext();
  if (!ctx) return;
  const source = ctx.createBufferSource(), g = ctx.createGain(), p = new StereoPannerNode(ctx, { pan: side * 0.92 });
  g.gain.value = LOUD[name][0];
  source.connect(g).connect(p).connect(bus(ctx, 'effects'));
  void take(ctx, name).then((b) => { source.buffer = b; source.start(); });
  source.onended = () => p.disconnect();
}

let beds: { gain: Record<Layer, GainNode>; water: PannerNode } | undefined;
function begin(ctx: AudioContext) {
  const gain = {} as Record<Layer, GainNode>, water = place(ctx, 2054, 3, -15, bus(ctx, 'ambience'), 4);
  beds = { gain, water };
  void loadRecorded(ctx).then(() => (Object.keys(LAYERS) as Layer[]).forEach(async (name) => {
    const source = ctx.createBufferSource();
    source.buffer = recorded.get(name)?.[0] ?? await make(ctx, name);
    source.loop = true;
    // Making it can take longer than the way in does, so each comes up by itself.
    const up = new GainNode(ctx, { gain: 0 });
    source.connect(up).connect(gain[name]);
    source.start();
    rise(up, ctx.currentTime);
  }));
  for (const name of Object.keys(LAYERS) as Layer[]) { gain[name] = ctx.createGain(); gain[name].gain.value = 0; gain[name].connect(name === 'water' ? water : bus(ctx, 'ambience')); }
  (Object.keys(SOUNDS) as Exclude<Sound, 'whistle'>[]).forEach((name) => ready.set(name, make(ctx, name)));
}

const walk = { x: 0, z: 0, went: 0, left: false, times: [] as number[] };
/** Footsteps behind you that stop just after yours. */
let follower: { until: number; steps: number } | undefined;
const behind = (d: number, off = 0) => { const s = Math.sin(me.camYaw), c = Math.cos(me.camYaw); return { x: me.x + s * d + c * off, z: me.z + c * d - s * off }; };
const safe = (p: { x: number; z: number }) => mayScare(p.x, p.z) && mayScare(me.x, me.z);

function mySteps(now: number) {
  const moved = Math.hypot(me.x - walk.x, me.z - walk.z);
  Object.assign(walk, { x: me.x, z: me.z });
  if (moved > 2 || me.seat !== undefined) return;
  walk.went += moved;
  if (walk.went > (me.anim === 2 ? 1.15 : 0.74) && me.vy === 0) {
    walk.went = 0;
    walk.left = !walk.left;
    walk.times = [...walk.times.slice(-6), now];
    play('step', ground(me.x + Math.cos(me.yaw) * (walk.left ? 0.15 : -0.15), me.z - Math.sin(me.yaw) * (walk.left ? 0.15 : -0.15), 0), { loud: me.anim === 2 ? 2.2 : 1.6 });
    if (follower) {
      const p = behind(4.6, (Math.random() - 0.5) * 0.8);
      if (now > follower.until) follower = undefined;
      else if (++follower.steps && safe(p)) play('step', ground(p.x, p.z, 0), { after: 0.27 + Math.random() * 0.05, loud: 1.3 });
    }
  } else if (follower && follower.steps > 3 && now - (walk.times.at(-1) ?? 0) > 750) {
    // You have stopped. It has not, quite.
    const p = behind(3.9), q = behind(3.4);
    follower = undefined;
    if (safe(p) && safe(q)) { play('step', ground(p.x, p.z, 0), { loud: 1.4 }); play('step', ground(q.x, q.z, 0), { after: 0.62, loud: 1.2 }); }
  }
}
/** The gaps between your last few steps, for whoever whistles them back. */
const rhythm = () => { const g = walk.times.slice(1).map((t, i) => (t - walk.times[i]!) / 1000).filter((s) => s < 1.6).map((s) => Math.max(0.24, s)); return g.length >= 3 ? g.slice(-5) : [0.55, 0.55, 0.3, 0.55]; };

onScare((kind, x, z) => {
  const now = performance.now();
  if (kind === 'twig') play('twig', ground(x, z));
  if (kind === 'steps') follower = { until: now + 26_000, steps: 0 };
  if (kind === 'breath') atEar('breath', Math.random() < 0.5 ? -1 : 1);
  if (kind === 'whistle') play('whistle', ground(x, z, 1.5), { gaps: rhythm() });
  if (kind === 'call') play('call', ground(x, z, 3));
  if (kind === 'bell') play('bell', ground(WEST.x, WEST.z, 8), { loud: 1.2 });
  if (kind === 'knock') {
    play('knock', ground(x, z, 1.3));
    const other = { x: 2 * me.x - x, z: 2 * me.z - z };
    if (safe(other)) play('knock', ground(other.x, other.z, 1.3), { after: 2.9 });
  }
  if (kind === 'dim') play('pass', ground(me.x - Math.sin(me.camYaw) * 9, me.z - Math.cos(me.camYaw) * 9, 1.5));
  if (kind === 'birds') play('birds', ground(x, z, 9));
  if (kind === 'prints') for (const [i, after] of [0, 0.7, 1.9].entries()) play('step', ground(2002.2, 68.6, 1.2), { after, loud: 1.4 - i * 0.2 });
});
/** Where the campus would be. */
const WEST = { x: 1905, z: 30 };

const moods = new Map<number, number>();
function calls() {
  for (const [id, a] of beasts) {
    const was = moods.get(id), kind = BEASTS[id];
    moods.set(id, a.mood);
    if (was === undefined || was === a.mood) continue;
    if (kind === 'owl' && a.mood === MOOD.call) play('hoot', a);
    if (kind === 'stag' && a.mood === MOOD.run) play('bark', { ...a, y: a.y + 1 });
    if (kind === 'bats' && a.mood === MOOD.call) play('squeak', a);
  }
}

/** Old lanterns that burned a moment ago: a new one catches with a sound. */
let burning: Set<string> | undefined;
function flames() {
  const { lanterns, done } = get().light, now = new Set(lanterns.filter((l) => l.lit).map((l) => `${l.x} ${l.z}`));
  if (burning && burning.size + 1 === now.size) for (const l of lanterns) if (l.lit && !burning.has(`${l.x} ${l.z}`)) play('flame', ground(l.x, l.z, 0.7), { loud: done ? 1.3 : 1 });
  burning = lanterns.length ? now : undefined;
}

let creakAt = 0;
/** Once a frame in the woods. */
export function forest(camera: THREE.Camera) {
  const ctx = audioContext();
  if (!ctx || !inWoods(me.x)) return;
  if (!beds) begin(ctx);
  const now = performance.now(), quiet = calmness(now), { gain, water } = beds!, scary = get().courage === 'scary' && mayScare(me.x, me.z);
  // Insects stop when it is near, which is often the only warning.
  const wolf = hunter.shown && hunter.kind === 'werewolf' && Math.hypot(hunter.x - me.x, hunter.z - me.z) < 60, hushed = scary && wolf ? 0.05 : watcher.shown && Math.hypot(watcher.x - me.x, watcher.z - me.z) < 22 && scary ? 0.08 : 1;
  const want: Record<Layer, number> = { wind: quiet * (0.75 + 0.25 * air.open.value), insects: quiet * hushed * air.night.value, water: 0.35 + 0.65 * quiet, hum: scary ? 0.55 + 0.45 * (1 - air.open.value) : 0 };
  for (const name of Object.keys(want) as Layer[]) gain[name].gain.setTargetAtTime(BED[name] * want[name], ctx.currentTime, name === 'insects' ? 0.25 : 0.5);
  // The stream sounds from its nearest point.
  const { x, z } = camera.position;
  let best = STREAM[0]!, near = Infinity;
  for (const p of STREAM) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < near) { near = d; best = p; } }
  water.positionX.value = best[0]; water.positionY.value = waterLevel(best[0]); water.positionZ.value = best[1];
  mySteps(now);
  calls();
  flames();
  if (now > creakAt) {
    const w = Math.random() * 6.28, d = 9 + Math.random() * 12, p = { x: me.x + Math.sin(w) * d, z: me.z + Math.cos(w) * d };
    if (creakAt && quiet > 0.9 && safe(p)) play('creak', ground(p.x, p.z, 5), { loud: 0.5 + Math.random() * 0.4 });
    creakAt = now + 16_000 + Math.random() * 30_000;
  }
}
