/** The loudest anything may ever be, of all sounds of the game together. */
export const LIMIT = 0.8;
/** The last step before the speakers: straight up to 0.5, then bending so that nothing passes LIMIT, however much is added up. */
export const limit = (x: number) => { const a = Math.abs(x), KNEE = 0.5; return a <= KNEE ? x : Math.sign(x) * (KNEE + (LIMIT - KNEE) * Math.tanh((a - KNEE) / (LIMIT - KNEE))); };
/** `limit` as a table for a WaveShaperNode, which reads -1 to 1; the sound is made four times quieter before it, to leave room. */
export const HEADROOM = 4;
export const limitCurve = () => Float32Array.from({ length: 8193 }, (_, i) => limit((i / 4096 - 1) * HEADROOM));
