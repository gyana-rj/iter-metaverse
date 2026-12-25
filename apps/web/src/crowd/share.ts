/** How much of the crowd each preset shows. */
export const SHARE = { high: 1, balanced: 0.55, low: 0.3 } as const;
const LEAST = 0.2;
/** Shows fewer students when frames take too long, and carefully more again. Feed it every frame's length in seconds; it gives the part to show, from LEAST to 1. */
export function governor(targetFps: number) {
  let part = 1, time = 0, frames = 0, slow = 0, good = 0, wait = 12;
  return (dt: number) => {
    if (dt > 0.25) { time = frames = 0; return part; } // a hidden tab or a loading hitch says nothing
    time += dt;
    frames++;
    if (time < 2) return part;
    if (frames / time >= targetFps * 0.92) {
      slow = 0;
      if ((good += time) >= wait && part < 1) { part = Math.min(1, part + 0.1); good = 0; }
    } else if (++slow === 2) {
      part = Math.max(LEAST, part - 0.2);
      slow = good = 0;
      wait = Math.min(300, wait * 2); // it waits longer each time before it tries again
    }
    time = frames = 0;
    return part;
  };
}
