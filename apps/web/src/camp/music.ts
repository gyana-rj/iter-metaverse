import { CHORDS, TRACKS } from '@iter/shared';

/** All of this is written here, not sampled or copied: three short loops in G, and a plucked string. */
const RATE = 24_000, TAU = Math.PI * 2;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const pause = () => new Promise((r) => setTimeout(r));

/** One loop being written. Notes that ring past the end carry on at the start, so the seam cannot be heard. */
class Loop {
  readonly data: Float32Array<ArrayBuffer>;
  private beat: number;
  private seed = 7;
  constructor(bpm: number, beats: number) { this.beat = 60 / bpm; this.data = new Float32Array(Math.round(this.beat * beats * RATE)); }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** `at` and `long` are in beats; `wave` gets the time in seconds and how far through the note it is, 0 to 1. */
  add(at: number, long: number, vol: number, wave: (t: number, k: number) => number, attack = 0.005, tail = 0.05) {
    const from = Math.round(at * this.beat * RATE), n = Math.round((long * this.beat + tail) * RATE), d = this.data;
    for (let i = 0; i < n; i++) {
      const t = i / RATE, left = (n - i) / RATE;
      d[(from + i) % d.length]! += wave(t, i / n) * vol * Math.min(1, t / attack) * Math.min(1, left / tail);
    }
  }
  pad(at: number, long: number, midi: number, vol: number) { const w = TAU * hz(midi); this.add(at, long, vol, (t) => Math.sin(w * t + 0.4 * Math.sin(w * 1.002 * t)) + 0.5 * Math.sin(w * 1.004 * t), 0.5, 0.7); }
  /** An electric piano: a sine with a bell on top that dies first. */
  keys(at: number, long: number, midi: number, vol: number) { const w = TAU * hz(midi); this.add(at, long, vol, (t) => Math.sin(w * t + 0.9 * Math.exp(-t * 5) * Math.sin(w * 2 * t)) * Math.exp(-t * 1.6) * (1 + 0.12 * Math.sin(t * 28)), 0.004, 0.15); }
  pluck(at: number, midi: number, vol: number, fade = 5) { const w = TAU * hz(midi); this.add(at, 1.6, vol, (t) => (Math.sin(w * t) + 0.35 * Math.sin(2 * w * t) * Math.exp(-t * 9) + 0.12 * Math.sin(4 * w * t) * Math.exp(-t * 20)) * Math.exp(-t * fade), 0.002); }
  bass(at: number, long: number, midi: number, vol: number) { const w = TAU * hz(midi); this.add(at, long, vol, (t) => Math.tanh(1.6 * Math.sin(w * t) + 0.4 * Math.sin(2 * w * t)) * Math.exp(-t * 1.4), 0.006, 0.04); }
  kick(at: number, vol: number) { this.add(at, 0.4, vol, (t) => Math.sin(TAU * (47 * t + 5.5 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 11), 0.001); }
  noise(at: number, vol: number, fade: number, soft: number) { let v = 0; this.add(at, 0.3, vol, (t) => { const n = this.rnd() * 2 - 1; v += (n - v) * soft; return (soft > 0.9 ? n - v : v) * Math.exp(-t * fade); }, 0.001); }
  hat(at: number, vol: number) { let last = 0; this.add(at, 0.15, vol, (t) => { const n = this.rnd() * 2 - 1, out = n - last; last = n; return out * Math.exp(-t * 70); }, 0.001, 0.02); }
  snare(at: number, vol: number) { this.noise(at, vol, 17, 0.55); this.add(at, 0.2, vol * 0.5, (t) => Math.sin(TAU * 185 * t) * Math.exp(-t * 26), 0.001); }
}

const BEATS = 32, SCALE = [67, 69, 71, 74, 76, 79, 81]; // G major without its two sharp corners
const WRITE: Record<(typeof TRACKS)[number]['name'], (l: Loop, bar: number) => void> = {
  Chill: (l, bar) => {
    const b = bar * 4, chord = [[55, 59, 62, 66], [52, 59, 62, 67], [48, 55, 59, 64], [50, 57, 62, 64]][bar % 4]!;
    chord.forEach((m) => l.pad(b, 4, m, 0.05));
    l.bass(b, 2.6, chord[0]! - 12, 0.16);
    [0, 0.75, 1.5, 2.5, 3.25].forEach((t, i) => { if (l.rnd() < 0.82) l.pluck(b + t, SCALE[(bar * 2 + i * 3) % SCALE.length]!, 0.1, 3.5); });
    if (bar % 2) l.pluck(b + 3.5, SCALE[(bar + 4) % SCALE.length]! + 12, 0.045, 3);
  },
  Dance: (l, bar) => {
    const b = bar * 4, [root, ...up] = [[40, 59, 64, 67], [48, 60, 64, 67], [43, 59, 62, 67], [50, 57, 62, 66]][bar % 4]! as [number, ...number[]];
    for (let k = 0; k < 4; k++) { l.kick(b + k, 0.5); l.hat(b + k + 0.5, 0.09); l.hat(b + k + 0.25, 0.03); l.hat(b + k + 0.75, 0.04); l.bass(b + k + 0.5, 0.4, root - (root > 45 ? 12 : 0), 0.2); if (k % 2) l.snare(b + k, 0.2); }
    for (const t of [0.75, 1.5, 2.75, 3.5]) up.forEach((m) => l.keys(b + t, 0.3, m, 0.055));
    for (let k = 0; k < 8; k++) if ((k * 3 + bar) % 8 < 5) l.pluck(b + k / 2, up[(k + bar) % 3]! + 12, 0.075, 8);
  },
  'Lo-fi': (l, bar) => {
    const b = bar * 4, chord = [[48, 59, 64, 67], [47, 57, 62, 66], [45, 55, 60, 64], [43, 54, 59, 62]][bar % 4]!, late = 0.16;
    chord.slice(1).forEach((m, i) => { l.keys(b + i * 0.03, 1.9, m, 0.085); l.keys(b + 2.5 + late + i * 0.03, 1.2, m, 0.06); });
    l.bass(b, 1.3, chord[0]! - 12, 0.2);
    l.bass(b + 2.5 + late, 1, chord[0]! - 5, 0.14);
    l.kick(b, 0.4); l.kick(b + 1.5 + late, 0.24); l.kick(b + 2.5 + late, 0.32);
    l.snare(b + 1.03, 0.2); l.snare(b + 3.03, 0.2);
    for (let k = 0; k < 8; k++) l.hat(b + k / 2 + (k % 2 ? late : 0), k % 2 ? 0.035 : 0.05);
    if (bar % 2) [1.5, 2, 3.5].forEach((t, i) => l.keys(b + t + late, 0.5, SCALE[(bar + i * 2) % SCALE.length]!, 0.06));
    for (let k = 0; k < 14; k++) l.noise(b + l.rnd() * 4, 0.012 + 0.02 * l.rnd(), 900, 0.8); // a dusty record
  },
};

const tracks = new Map<number, Promise<AudioBuffer>>();
/** Written bar by bar with a breath between, so the game never stops for it. Even in loudness from track to track. */
export function track(ctx: AudioContext, n: number) {
  const made = tracks.get(n) ?? (async () => {
    const { name, bpm } = TRACKS[n]!, loop = new Loop(bpm, BEATS);
    for (let bar = 0; bar < BEATS / 4; bar++) { WRITE[name](loop, bar); await pause(); }
    const loud = Math.sqrt(loop.data.reduce((s, v) => s + v * v, 0) / loop.data.length);
    const b = ctx.createBuffer(1, loop.data.length, RATE);
    b.copyToChannel(loop.data.map((v) => Math.tanh((v * 0.13) / loud)), 0);
    return b;
  })();
  tracks.set(n, made);
  return made;
}

const OPEN = [40, 45, 50, 55, 59, 64]; // E A D G B E
const chords = new Map<number, AudioBuffer>();
/** Six plucked strings, one just after the other. The delay line is read between samples, so every string is exactly in tune. */
export function chord(ctx: AudioContext, n: number) {
  const known = chords.get(n);
  if (known) return known;
  const rate = ctx.sampleRate, len = Math.round(rate * 2.8), out = new Float32Array(len);
  let turn = 0;
  CHORDS[n]!.frets.forEach((fret, s) => {
    if (fret < 0) return;
    const wait = rate / hz(OPEN[s]! + fret) - 0.5, size = Math.ceil(wait) + 2, line = new Float32Array(size), from = Math.round(rate * 0.022 * turn++);
    // A soft pick: noise with its edge taken off.
    let v = 0;
    for (let i = 0; i < size; i++) line[i] = v += (Math.random() * 2 - 1 - v) * 0.5;
    const whole = Math.floor(wait), part = wait - whole;
    for (let i = 0, w = 0; from + i < len; i++, w = (w + 1) % size) {
      const a = line[(w - whole + size) % size]!, b = line[(w - whole - 1 + size) % size]!, c = line[(w - whole - 2 + 2 * size) % size]!;
      const y = 0.4985 * (a + (b - a) * part + b + (c - b) * part);
      line[w] = y;
      out[from + i]! += y * 0.3 * Math.min(1, (len - from - i) / (rate * 0.3));
    }
  });
  const b = ctx.createBuffer(1, len, rate);
  b.copyToChannel(out, 0);
  chords.set(n, b);
  return b;
}
