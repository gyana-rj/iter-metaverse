import { CAMP } from '@iter/shared';
import * as THREE from 'three';
import { audioContext } from '../audio.ts';
import { get } from '../store.ts';
import { fire } from './fire.ts';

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

let gain: GainNode | undefined, out: GainNode | undefined;
/** Where every sound of the camp goes, at a place 1 m above the ground. */
export function speakerAt(ctx: AudioContext, x: number, y: number, z: number, reach: number) {
  const p = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'exponential', refDistance: 2.2, rolloffFactor: 1.5, maxDistance: reach, positionX: x, positionY: y, positionZ: z });
  p.connect(bus(ctx));
  return p;
}
export function bus(ctx: AudioContext) {
  if (!out) { out = ctx.createGain(); out.connect(ctx.destination); }
  return out;
}

const ahead = new THREE.Vector3();
/** Once a frame while in the woods: ears where the camera is, fire as loud as it burns. */
export function listen(camera: THREE.Camera) {
  const ctx = audioContext();
  if (!ctx) return;
  const { listener: l } = ctx, now = ctx.currentTime, { x, y, z } = camera.position;
  camera.getWorldDirection(ahead);
  if (l.positionX) {
    l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
    l.forwardX.value = ahead.x; l.forwardY.value = ahead.y; l.forwardZ.value = ahead.z;
  } else { l.setPosition(x, y, z); l.setOrientation(ahead.x, ahead.y, ahead.z, 0, 1, 0); } // Firefox
  if (!gain) {
    gain = ctx.createGain();
    gain.gain.value = 0;
    const source = ctx.createBufferSource();
    source.buffer = crackle(ctx);
    source.loop = true;
    source.connect(gain).connect(speakerAt(ctx, CAMP.x, CAMP.y + 0.4, CAMP.z, 60));
    source.start();
  }
  gain.gain.setTargetAtTime(0.35 + 0.75 * fire.power.value, now, 0.4);
  bus(ctx).gain.setTargetAtTime(get().muted || !get().woods ? 0 : 1, now, 0.08);
}
/** Leaving the woods. */
export function hush() { const ctx = audioContext(); if (ctx && out) out.gain.setTargetAtTime(0, ctx.currentTime, 0.1); }
