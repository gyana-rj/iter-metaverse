const { sin, max, min, abs, PI, floor } = Math, TAU = PI * 2;
/** Many people talking at once, too far off to make out a word: seven seconds that repeat without a seam. Samples between -1 and 1. */
export function murmur(rate: number, rnd: () => number): Float32Array {
  const n = floor(rate * 7), out = new Float32Array(n);
  for (let voice = 0; voice < 11; voice++) {
    const pitch = voice % 2 ? 105 + rnd() * 35 : 185 + rnd() * 50, loud = 0.4 + rnd() * 0.6, start = floor(rnd() * n);
    for (let at = 0; at < n;) {
      // A syllable: a hum with the mouth open to some vowel, or a short rest.
      const long = floor(rate * (0.11 + rnd() * 0.16)), rest = rnd() < 0.24, f1 = 300 + rnd() * 450, f2 = 900 + rnd() * 1100, tone = pitch * (0.9 + rnd() * 0.25);
      let l1 = 0, m1 = 0, l2 = 0, m2 = 0, phase = 0;
      const k1 = 2 * sin((PI * f1) / rate), k2 = 2 * sin((PI * f2) / rate);
      if (!rest) for (let i = 0; i < long && at + i < n; i++) {
        const t = i / long, e = sin(PI * t) ** 0.7;
        phase += (tone * (1 + 0.05 * sin(t * 5))) / rate;
        const buzz = 2 * (phase - floor(phase)) - 1 + (rnd() - 0.5) * 0.5;
        l1 += k1 * m1; m1 += k1 * (buzz - l1 - m1 / 5);
        l2 += k2 * m2; m2 += k2 * (buzz - l2 - m2 / 7);
        out[(start + at + i) % n]! += (m1 / 5 + (0.45 * m2) / 7) * e * loud;
      }
      at += rest ? long * 2 : long;
    }
  }
  // Walls and distance take the edge off.
  let soft = 0, top = 0;
  for (let turn = 0; turn < 2; turn++) for (let i = 0; i < n; i++) { soft += (out[i]! - soft) * min(1, (TAU * 1500) / rate); if (turn) out[i] = soft; }
  for (const v of out) top = max(top, abs(v));
  for (let i = 0; i < n; i++) out[i]! /= top || 1;
  return out;
}
