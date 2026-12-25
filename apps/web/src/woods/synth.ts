/** Every sound of the woods, made from nothing. Pure: gives samples between -1 and 1, different each time. */
export type Rnd = () => number;
export type Make = (rate: number, rnd: Rnd) => Float32Array;
const { sin, cos, exp, floor, max, min, abs, PI } = Math, TAU = PI * 2;
const empty = (rate: number, s: number) => new Float32Array(Math.round(rate * s));
const span = (rnd: Rnd, a: number, b: number) => a + rnd() * (b - a);
/** Makes the loudest sample `peak`, and closes both ends softly so nothing clicks. */
function finish(d: Float32Array, peak: number, rate: number, ends = 0.004) {
  let top = 0;
  for (const v of d) top = max(top, abs(v));
  const n = floor(rate * ends);
  for (let i = 0; i < d.length; i++) d[i]! *= (peak / (top || 1)) * min(1, i / n, (d.length - 1 - i) / n);
  return d;
}
/** A band of frequencies, as a filter that is asked sample by sample. */
function band(rate: number, f: number, q: number) {
  let low = 0, mid = 0;
  return (x: number, at = f) => { const k = 2 * sin((PI * min(at, rate / 6.5)) / rate); low += k * mid; mid += k * (x - low - mid / q); return mid / q; };
}
const softer = (k: number) => { let v = 0; return (x: number) => (v += (x - v) * k); };
/** Rings at some frequencies from one blow, as wood and metal do. */
function strike(d: Float32Array, rate: number, at: number, loud: number, modes: readonly (readonly [f: number, gain: number, fade: number])[]) {
  for (const [f, gain, fade] of modes) for (let i = 0, from = floor(at * rate); i < fade * 7 * rate && from + i < d.length; i++) { const t = i / rate; d[from + i]! += loud * gain * exp(-t / fade) * sin(TAU * f * t) * min(1, t * 900); }
}
/** Echoes from far trunks: fainter and duller each time. */
function woods(d: Float32Array, rate: number, wet: number, rnd: Rnd) {
  for (const [delay, k] of [[0.09, 0.5], [0.17, 0.42], [0.31, 0.34], [0.47, 0.25], [0.71, 0.18]] as const) {
    const n = floor(rate * delay * (0.85 + rnd() * 0.3)), dull = softer(0.22);
    for (let i = n; i < d.length; i++) d[i]! += dull(d[i - n]!) * k * wet;
  }
  return d;
}
/** Joins the end of a loop to its beginning. */
function loop(d: Float32Array, rate: number, s: number) {
  const n = floor(rate * s), out = d.slice(0, d.length - n);
  for (let i = 0; i < n; i++) { const k = i / n; out[i] = d[i]! * Math.sqrt(k) + d[out.length + i]! * Math.sqrt(1 - k); }
  return out;
}
function level(d: Float32Array, peak: number) { let top = 0; for (const v of d) top = max(top, abs(v)); for (let i = 0; i < d.length; i++) d[i]! *= peak / top; return d; }

const thud = (d: Float32Array, rate: number, rnd: Rnd, at: number, loud: number) => {
  strike(d, rate, at, loud * 0.5, [[span(rnd, 62, 84), 1, 0.035]]);
  const dull = softer(0.32), long = span(rnd, 0.07, 0.11);
  // Needles and small twigs give way in little grains.
  for (let i = 0, from = floor(at * rate); i < long * 3 * rate && from + i < d.length; i++) d[from + i]! += loud * dull(rnd() * 2 - 1) * exp(-i / rate / long) * (rnd() < 0.16 ? 1.5 : 0.35);
};

/** Folds that flutter unevenly in a deep chest. */
function throaty(rate: number, rnd: Rnd, long: number, base: number, peak: number) {
  const d = empty(rate, long + 0.7), low = band(rate, 240, 2.5), high = band(rate, 760, 2.2), rough = softer(0.02);
  let phase = 0;
  for (let i = 0; i < long * rate; i++) {
    const k = i / (long * rate), n = rnd() * 2 - 1, shake = rough(n) * 6, f = base * (1 + 0.5 * sin(PI * min(1, k * 1.3)) + shake * 0.5);
    phase = (phase + f / rate) % 1;
    const fold = exp(-phase * 7) * (1 + 0.6 * shake) + n * 0.22 * (1 - phase), open = sin(PI * k) ** 0.6;
    d[i] = (low(fold, 200 + 180 * open) + 0.7 * high(fold, 520 + 420 * open)) * min(1, k * 8) * min(1, (1 - k) * 2.6);
  }
  return finish(woods(d, rate, 0.6, rnd), peak, rate, 0.02);
}

/** Played once, at a place. */
export const SOUNDS = {
  twig(rate, rnd) {
    const d = empty(rate, 0.6), n = 1 + floor(rnd() * 3);
    for (let k = 0, at = 0.01; k < n; k++, at += span(rnd, 0.03, 0.13)) {
      const f = span(rnd, 900, 1700);
      strike(d, rate, at, k ? 0.45 : 1, [[f, 0.6, 0.006], [f * 1.9, 0.5, 0.004], [f * 3.3, 0.3, 0.0025], [span(rnd, 240, 340), 0.5, 0.012]]);
      for (let i = 0, from = floor(at * rate); i < rate * 0.012; i++) d[from + i]! += (rnd() * 2 - 1) * exp(-i / rate / 0.0022) * (k ? 0.4 : 0.9);
    }
    return finish(woods(d, rate, 0.35, rnd), 0.9, rate, 0.001);
  },
  step(rate, rnd) { const d = empty(rate, 0.34); thud(d, rate, rnd, 0, 0.7); thud(d, rate, rnd, span(rnd, 0.07, 0.1), 0.4); return finish(d, 0.8, rate, 0.002); },
  knock(rate, rnd) {
    const d = empty(rate, 2.4), f = span(rnd, 150, 200), gap = span(rnd, 0.34, 0.5);
    for (let k = 0; k < 3; k++) strike(d, rate, 0.01 + k * gap + rnd() * 0.02, 1 - k * 0.12, [[f, 1, 0.05], [f * 2.32, 0.55, 0.03], [f * 4.1, 0.3, 0.014], [f * 7.7, 0.16, 0.006]]);
    return finish(woods(d, rate, 0.8, rnd), 0.9, rate, 0.001);
  },
  /** Far away, and almost a person: a throat and two vowels, but the note bends the wrong way. */
  call(rate, rnd) {
    const long = span(rnd, 1.7, 2.4), d = empty(rate, long + 1.6), base = span(rnd, 250, 330), one = band(rate, 500, 6), two = band(rate, 900, 8), air = softer(0.3), dull = softer(0.28);
    let phase = 0, wander = 0;
    for (let i = 0; i < long * rate; i++) {
      const k = i / (long * rate), t = i / rate;
      wander += ((rnd() * 2 - 1) * 0.06 - wander) * 0.0009;
      const f = base * (k < 0.3 ? 1 + k * 1.1 : 1.33 - (k - 0.3) * 0.72) * (1 + 0.016 * sin(TAU * 4.7 * t) * min(1, k * 3) + wander);
      phase = (phase + f / rate) % 1;
      const throat = (1 - 2 * phase) * 0.8 + air(rnd() * 2 - 1) * 0.35, open = sin(PI * min(1, k * 1.4)), loud = min(1, k * 7) * min(1, (1 - k) * 3.2);
      d[i] = dull(one(throat, 380 + 380 * open) + 0.8 * two(throat, 820 + 330 * open)) * loud;
    }
    return finish(woods(d, rate, 1.1, rnd), 0.8, rate, 0.03);
  },
  /** The campus bell, slower than it should be, and a little flat each time. */
  bell(rate, rnd) {
    const d = empty(rate, 12), f = span(rnd, 196, 214);
    for (let k = 0; k < 3; k++) { const g = f * (1 - 0.045 * k - rnd() * 0.01); strike(d, rate, 0.02 + k * (2.9 + rnd() * 0.5), 1 - k * 0.15, [[g * 0.5, 0.45, 1.5], [g, 0.7, 1.05], [g * 1.19, 0.5, 0.8], [g * 1.53, 0.32, 0.55], [g * 2.03, 0.4, 0.42], [g * 2.71, 0.2, 0.22], [g * 4.2, 0.12, 0.09]]); }
    return finish(woods(d, rate, 0.6, rnd), 0.8, rate, 0.01);
  },
  breath(rate, rnd) {
    const into = span(rnd, 0.6, 0.85), out = span(rnd, 1.0, 1.4), d = empty(rate, into + out + 0.25), a = band(rate, 1100, 1.6), b = band(rate, 2300, 2.2);
    for (let i = 0; i < d.length; i++) {
      const t = i / rate, first = t < into, k = first ? t / into : (t - into - 0.12) / out, loud = k > 0 && k < 1 ? (first ? k ** 1.6 * min(1, (1 - k) * 8) * 0.55 : min(1, k * 7) * (1 - k) ** 1.5) : 0, n = rnd() * 2 - 1;
      d[i] = (a(n, first ? 1000 + 700 * k : 1300 - 700 * k) + 0.6 * b(n)) * loud * (1 + 0.12 * sin(t * 47));
    }
    return finish(d, 0.75, rate, 0.02);
  },
  creak(rate, rnd) {
    const long = span(rnd, 0.9, 2.1), d = empty(rate, long + 0.8), f = span(rnd, 260, 420);
    // Wood that sticks and slips: ever quicker little knocks, then slower.
    for (let t = 0.02, k = 0; t < long; t += k) { const u = t / long; k = 1 / (16 + 46 * sin(PI * u) * (0.7 + rnd() * 0.5)); strike(d, rate, t, sin(PI * u) * span(rnd, 0.5, 1), [[f * (1 + 0.25 * u), 1, 0.012], [f * 2.4, 0.5, 0.007], [f * 5.2, 0.2, 0.003]]); }
    return finish(woods(d, rate, 0.7, rnd), 0.7, rate, 0.01);
  },
  /** Many wings at once, and a few cries. */
  birds(rate, rnd) {
    const d = empty(rate, 2.8);
    for (let k = 0; k < 16; k++) {
      const at = rnd() ** 1.6 * 0.9, beat = span(rnd, 11, 17), dull = softer(span(rnd, 0.2, 0.42)), long = span(rnd, 0.8, 1.6);
      for (let i = 0, from = floor(at * rate); i < long * rate && from + i < d.length; i++) { const t = i / rate, flap = max(0, sin(TAU * beat * t)) ** 3; d[from + i]! += dull(rnd() * 2 - 1) * flap * min(1, t * 14) * exp(-t * 2.1) * 0.5; }
    }
    for (let k = 0; k < 4; k++) { const at = span(rnd, 0.05, 1.1), f = span(rnd, 1500, 2300); let ph = 0; for (let i = 0, from = floor(at * rate); i < rate * 0.09 && from + i < d.length; i++) { const u = i / (rate * 0.09); ph += (f * (1 - 0.35 * u)) / rate; d[from + i]! += sin(TAU * ph) * sin(PI * u) * 0.22; } }
    return finish(woods(d, rate, 0.4, rnd), 0.85, rate);
  },
  /** Something large going by behind the fog. */
  pass(rate, rnd) {
    const d = empty(rate, 4.2), low = band(rate, 90, 1.1), dull = softer(0.05);
    for (let i = 0; i < d.length; i++) { const k = i / d.length; d[i] = (low(rnd() * 2 - 1, 60 + 90 * sin(PI * k)) + dull(rnd() * 2 - 1) * 0.6) * sin(PI * k) ** 2; }
    return finish(d, 0.7, rate, 0.05);
  },
  /** Brown wood owl: a low "hoo", then two that run together. */
  hoot(rate, rnd) {
    const d = empty(rate, 2.7), f = span(rnd, 330, 375);
    for (const [at, long, k] of [[0.02, 0.32, 0.7], [0.75, 0.2, 0.8], [1.0, 0.62, 1]] as const) { let ph = 0; for (let i = 0, from = floor(at * rate); i < long * rate; i++) { const u = i / (long * rate); ph += (f * (1 + 0.05 * sin(PI * u))) / rate; d[from + i]! += (sin(TAU * ph) + 0.14 * sin(TAU * 2 * ph)) * sin(PI * u) ** 0.7 * k; } }
    return finish(woods(d, rate, 0.7, rnd), 0.7, rate, 0.02);
  },
  /** The alarm of a chital: one short, high bark. */
  bark(rate, rnd) {
    const d = empty(rate, 0.9), a = band(rate, 1100, 5), f = span(rnd, 780, 900); let ph = 0;
    for (let i = 0; i < rate * 0.13; i++) { const u = i / (rate * 0.13); ph = (ph + (f * (1 + 0.35 * sin(PI * u))) / rate) % 1; d[i] = a((1 - 2 * ph) + (rnd() - 0.5) * 0.5) * sin(PI * u) ** 0.5; }
    return finish(woods(d, rate, 0.7, rnd), 0.7, rate);
  },
  squeak(rate, rnd) {
    const d = empty(rate, 1.6);
    for (let k = 0; k < 12; k++) { const at = rnd() * 1.4, f = span(rnd, 4600, 7200); let ph = 0; for (let i = 0, from = floor(at * rate); i < rate * 0.03 && from + i < d.length; i++) { const u = i / (rate * 0.03); ph += (f * (1 - 0.3 * u)) / rate; d[from + i]! += sin(TAU * ph) * sin(PI * u) * span(rnd, 0.4, 1); } }
    return finish(d, 0.5, rate);
  },
  /** An old lantern catches: a soft breath of flame and a warm note. */
  flame(rate, rnd) {
    const d = empty(rate, 2.4), dull = softer(0.12);
    for (let i = 0; i < rate * 0.7; i++) { const u = i / (rate * 0.7); d[i] = dull(rnd() * 2 - 1) * sin(PI * u ** 0.4) * 1.6; }
    strike(d, rate, 0.18, 0.4, [[392, 1, 0.45], [588, 0.6, 0.4], [784, 0.3, 0.3]]);
    return finish(d, 0.6, rate, 0.01);
  },
  /** Far off: up to a long note that sinks at the end, with a second voice a little apart, as wolves do. */
  howl(rate, rnd) {
    const long = span(rnd, 3.4, 4.2), d = empty(rate, long + 1.8), base = span(rnd, 235, 285);
    for (const [part, gain] of [[1, 1], [1.012, 0.4]] as const) {
      const one = band(rate, 520, 5), two = band(rate, 1050, 7), dull = softer(0.3), air = softer(0.25);
      let phase = 0;
      for (let i = 0; i < long * rate; i++) {
        const k = i / (long * rate), t = i / rate, rise = min(1, k / 0.16), f = base * part * (0.62 + 0.98 * rise * (2 - rise) - 0.55 * max(0, k - 0.72) / 0.28 * 0.6) * (1 + 0.007 * sin(TAU * 5.1 * t) * min(1, k * 4));
        phase = (phase + f / rate) % 1;
        const throat = (1 - 2 * phase) * 0.7 + air(rnd() * 2 - 1) * 0.2;
        d[i]! += dull(one(throat, 420 + 260 * rise) + 0.5 * two(throat)) * gain * min(1, k * 9) * min(1, (1 - k) * 3);
      }
    }
    return finish(woods(d, rate, 1.2, rnd), 0.8, rate, 0.03);
  },
  growl(rate, rnd) { return throaty(rate, rnd, span(rnd, 1.1, 1.6), span(rnd, 52, 64), 0.7); },
  roar(rate, rnd) { return throaty(rate, rnd, span(rnd, 2.0, 2.6), span(rnd, 74, 88), 0.88); },
} satisfies Record<string, Make>;
export type Sound = keyof typeof SOUNDS | 'whistle';

/** Someone whistles, in the rhythm of these gaps in seconds. */
export function whistle(rate: number, rnd: Rnd, gaps: readonly number[]) {
  const d = empty(rate, gaps.reduce((a, b) => a + b, 0) + 1.7), tune = [1, 0.89, 1, 0.75, 0.8, 0.67], f = span(rnd, 1050, 1250);
  let at = 0.02, ph = 0;
  [...gaps, 0.8].forEach((gap, n) => {
    const long = min(0.55, gap * 0.8), air = band(rate, f, 9);
    for (let i = 0, from = floor(at * rate); i < long * rate; i++) { const u = i / (long * rate), g = f * tune[n % tune.length]! * (0.97 + 0.03 * min(1, u * 5) + 0.004 * sin(i / rate * 34)); ph += g / rate; d[from + i]! += (sin(TAU * ph) * 0.8 + air(rnd() * 2 - 1, g) * 1.4) * min(1, u * 9) * min(1, (1 - u) * 4); }
    at += gap;
  });
  return finish(woods(d, rate, 0.8, rnd), 0.6, rate, 0.01);
}

/** Go round without a seam, all the time. */
export const LAYERS = {
  wind(rate, rnd) {
    const s = 14, d = empty(rate, s + 2), a = band(rate, 260, 0.9), b = band(rate, 620, 1.4), slow = softer(0.00006);
    for (let i = 0; i < d.length; i++) { const t = i / rate, gust = 0.55 + 0.25 * sin((TAU * t) / 7 + 1) + 0.2 * sin((TAU * t) / 3.2), n = rnd() * 2 - 1; d[i] = (a(n, 200 + 170 * gust) + 0.35 * gust * b(n)) * gust * (1 + slow(n)); }
    return level(loop(d, rate, 2), 0.6);
  },
  insects(rate, rnd) {
    const s = 9, d = empty(rate, s + 1);
    for (let k = 0; k < 7; k++) { const f = span(rnd, 3300, 5200), chirp = span(rnd, 1.1, 2.6), trill = span(rnd, 24, 38), loud = span(rnd, 0.3, 1), off = rnd() * 9; for (let i = 0; i < d.length; i++) { const t = i / rate + off; d[i]! += sin(TAU * f * t) * max(0, sin(TAU * trill * t)) * max(0, sin(TAU * chirp * t) - 0.2) * loud * 0.2; } }
    return level(loop(d, rate, 1), 0.4);
  },
  water(rate, rnd) {
    const d = empty(rate, 8), a = band(rate, 900, 0.9), b = band(rate, 420, 1.1);
    for (let i = 0; i < d.length; i++) { const n = rnd() * 2 - 1; d[i] = a(n) * 0.5 + b(n) * 0.5; }
    // Bubbles: short notes that rise.
    for (let k = 0; k < 170; k++) { const f = span(rnd, 350, 1100), from = floor(rnd() * (d.length - rate * 0.1)), long = span(rnd, 0.02, 0.06); let ph = 0; for (let i = 0; i < long * rate; i++) { const u = i / (long * rate); ph += (f * (1 + 0.5 * u)) / rate; d[from + i]! += sin(TAU * ph) * sin(PI * u) * 0.11; } }
    return level(loop(d, rate, 1), 0.5);
  },
  /** More felt than heard: two very low notes that beat against each other. The octave above is what small speakers can play. */
  hum(rate) {
    const d = empty(rate, 20); // whole numbers of waves, so it needs no join
    for (let i = 0; i < d.length; i++) { const t = i / rate; d[i] = sin(TAU * 41 * t) + 0.8 * sin(TAU * 43.5 * t) + 0.3 * sin(TAU * 82 * t) * (0.6 + 0.4 * cos(TAU * 0.15 * t)); }
    return level(d, 0.5);
  },
} satisfies Record<string, Make>;
export type Layer = keyof typeof LAYERS;
