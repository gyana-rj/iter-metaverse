const LIMIT = 30, SECONDS = 5; // frames a second, and for how long

/** Feed it every frame's length in seconds. True once the last five whole seconds were all below 30 frames a second. */
export function slowWatch() {
  let time = 0, frames = 0, slow = 0;
  return (dt: number) => {
    // A hidden tab or a loading hitch is not a slow phone.
    if (dt > 1) { time = frames = slow = 0; return false; }
    time += dt;
    frames++;
    if (time < 1) return false;
    slow = frames / time < LIMIT ? slow + 1 : 0;
    time = frames = 0;
    return slow >= SECONDS;
  };
}
