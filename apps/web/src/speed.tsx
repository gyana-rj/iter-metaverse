import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { slowWatch } from './slow.ts';
import { get, set, toast } from './store.ts';

/** Turns a phone that cannot keep up down to Low, once: whoever then picks another preset keeps it. */
export function SlowPhone() {
  const watch = useRef(slowWatch()), done = useRef(false);
  useFrame((_, dt) => {
    const { touch, profile, quality } = get();
    if (done.current || !touch || !profile || !watch.current(dt)) return;
    done.current = true;
    if (quality === 'low') return;
    set({ quality: 'low' });
    toast('This phone was running slowly, so graphics are now on Low. You can change it in Settings.', 7000);
  });
  return null;
}

export const showStats = new URLSearchParams(location.search).get('fps') === '1';
/** `?fps=1`: what a frame costs, all passes included. */
export function Stats() {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const { info } = gl, box = document.createElement('pre');
    box.id = 'stats';
    box.className = 'glass pointer-events-none fixed top-3 left-56 z-50 rounded-lg px-2 py-1 font-mono text-xs';
    document.body.append(box);
    info.autoReset = false;
    let frame = 0, frames = 0, since = performance.now();
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      frames++;
      if (now - since < 500) return;
      // Averaged, because shadows are only drawn every other frame.
      const ms = (now - since) / frames, { calls, triangles } = info.render;
      box.textContent = `${(1000 / ms).toFixed(0)} FPS\n${ms.toFixed(1)} ms\n${Math.round(calls / frames)} draw calls\n${Math.round(triangles / frames / 1000)}k triangles`;
      info.reset();
      frames = 0;
      since = now;
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); info.autoReset = true; box.remove(); };
  }, [gl]);
  return null;
}
