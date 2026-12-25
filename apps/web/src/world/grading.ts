import * as THREE from 'three';

/**
 * Colour grading with one small look-up table each for the day, the evening and the woods. The tables are made here, so nothing is downloaded.
 * Balanced and Low grade inside the ordinary shaders, which costs no extra pass; on High, Effects.tsx uses the same table.
 */
const N = 16, BYTES = N ** 3 * 4;
type Rgb = readonly [number, number, number];
/** `contrast` bends round the middle, `shadow` and `light` are added at the dark and the bright end. */
interface Look { contrast: number; colour: number; shadow: Rgb; light: Rgb }
const LOOKS = {
  day: { contrast: 0.22, colour: 0.94, shadow: [-0.006, 0, 0.014], light: [0.016, 0.006, -0.02] },
  evening: { contrast: 0.18, colour: 0.92, shadow: [-0.014, 0.002, 0.026], light: [0.03, 0.006, -0.03] },
  woods: { contrast: 0.12, colour: 0.84, shadow: [-0.008, 0.004, 0.006], light: [0.004, 0.008, -0.004] },
} as const satisfies Record<string, Look>;
export type Grade = keyof typeof LOOKS;

/** One colour, graded. Black, white and the order of greys stay as they are. */
export function graded([r, g, b]: Rgb, look: Look): Rgb {
  const curve = (v: number) => v + (v * v * (3 - 2 * v) - v) * look.contrast, c = [curve(r), curve(g), curve(b)] as const;
  const grey = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], dark = 4 * grey * (1 - grey) ** 3 * 1.6, bright = 4 * (1 - grey) * grey ** 3 * 1.6;
  const at = (i: 0 | 1 | 2) => Math.min(1, Math.max(0, grey + (c[i] - grey) * look.colour + look.shadow[i] * dark + look.light[i] * bright));
  return [at(0), at(1), at(2)];
}
function table(kind: Grade) {
  const out = new Uint8Array(BYTES); // alpha stays 0; the shader takes that as the sign that a table is there
  for (let i = 0; i < N ** 3; i++) out.set(graded([(i % N) / (N - 1), (Math.floor(i / N) % N) / (N - 1), Math.floor(i / N / N) / (N - 1)], LOOKS[kind]).map((v) => Math.round(v * 255)), i * 4);
  return out;
}
const tables = { day: table('day'), evening: table('evening'), woods: table('woods') };

export const lut = new THREE.Data3DTexture(new Uint8Array(BYTES), N, N, N);
lut.minFilter = lut.magFilter = THREE.LinearFilter;
lut.unpackAlignment = 1;
lut.clone = () => lut; // three.js copies every material's uniforms; all of them must share this one
let shown = '';
/** Shows one look, or a step on the way from one to another. */
export function showGrade(from: Grade, to: Grade = from, amount = 0) {
  const step = Math.round(amount * 24) / 24, name = `${from} ${to} ${step}`;
  if (name === shown) return;
  shown = name;
  const a = tables[from], b = tables[to], out = lut.image.data as Uint8Array;
  for (let i = 0; i < BYTES; i++) out[i] = a[i]! + (b[i]! - a[i]!) * step;
  lut.needsUpdate = true;
}
showGrade('day');

const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
/** Last line of a shader that draws straight to the screen. TONE_MAPPING is not set when an effect pass comes after, or for labels that must keep their colours. */
chunk.grade_fragment = `
#ifdef TONE_MAPPING
  vec4 toned = texture( gradeMap, clamp( gl_FragColor.rgb, 0.0, 1.0 ) * ${((N - 1) / N).toFixed(5)} + ${(0.5 / N).toFixed(5)} );
  if ( toned.a < 0.5 ) gl_FragColor.rgb = toned.rgb;
#endif`;
chunk.grade_pars_fragment = '\n#ifdef TONE_MAPPING\n  uniform sampler3D gradeMap;\n#endif\n';
// Every built-in material ends with its fog, and so do the shaders of the woods.
chunk.fog_pars_fragment += chunk.grade_pars_fragment;
chunk.fog_fragment += chunk.grade_fragment;
export const gradeUniforms = { gradeMap: { value: lut } };
for (const lib of [THREE.UniformsLib.fog, ...Object.values(THREE.ShaderLib).map((s) => s.uniforms)]) Object.assign(lib, gradeUniforms);
