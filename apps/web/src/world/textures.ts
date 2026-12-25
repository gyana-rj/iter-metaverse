import * as THREE from 'three';

/** The Poly Haven scans in public/textures (see CREDITS.md): average colour, and how many metres one tile covers. */
const SCANS = {
  grass: { mean: '#98835a', metres: 2.6 },
  dry: { mean: '#ad937a', metres: 2.3 },
  concrete: { mean: '#8e7a69', metres: 2.5 },
  paver: { mean: '#443a32', metres: 2.4 },
  plaster: { mean: '#aba2a1', metres: 2.6 },
} as const;
export type Scan = keyof typeof SCANS;

/** Pictures with a KTX2 copy, made by scripts/encode-textures.sh. */
const PACKED = new Set(['grass', 'dry', 'concrete', 'paver', 'woods-leaves', 'woods-far']);
/** App.tsx calls this once with the renderer: which compressed format to unpack to depends on the graphics card. */
export let graphicsReady: (gl: THREE.WebGLRenderer) => void;
const unpacker = new Promise<THREE.WebGLRenderer>((done) => { graphicsReady = done; }).then(async (gl) => {
  const { KTX2Loader } = await import('three/examples/jsm/loaders/KTX2Loader.js');
  return new KTX2Loader().setTranscoderPath(`${import.meta.env.BASE_URL}basis/`).detectSupport(gl); // our own copy of the decoder, from three.js
});
/** The KTX2 copy, or null if there is none or it cannot be read: then use the WebP. */
export const packed = async (file: string) => (PACKED.has(file) ? unpacker.then((u) => u.loadAsync(`${import.meta.env.BASE_URL}textures/${file}.ktx2`)).catch(() => null) : null);

const cache = new Map<string, THREE.Texture>();
/** One flat pixel until the picture arrives, and for good if it never does: surfaces then keep their colour and only lose their grain. */
function load(file: string, flat: string, srgb: boolean) {
  const known = cache.get(file);
  if (known) return known;
  const pixel = document.createElement('canvas');
  pixel.width = pixel.height = 1;
  const c = pixel.getContext('2d')!;
  c.fillStyle = flat;
  c.fillRect(0, 0, 1, 1);
  const t = new THREE.Texture<TexImageSource>(pixel);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  cache.set(file, t);
  packed(file).then(async (k) => {
    const image = k ? k.image as TexImageSource : await new THREE.ImageLoader().loadAsync(`${import.meta.env.BASE_URL}textures/${file}.webp`);
    t.dispose(); // the graphics card cannot resize a texture in place
    // Materials hold on to `t`, so it takes over what is in the compressed one.
    if (k) Object.assign(t, { isCompressedTexture: true, mipmaps: k.mipmaps, format: k.format, type: k.type, flipY: false, generateMipmaps: false, unpackAlignment: 1 });
    t.image = image;
    t.needsUpdate = true;
  }).catch(() => console.warn(`Texture ${file} did not load; using a flat colour`));
  return t;
}

export const scan = (name: Scan) => load(name, SCANS[name].mean, true);
export const scanNormals = (name: Exclude<Scan, 'dry'>) => load(`${name}-n`, '#8080ff', false);
export const metresPerTile = (name: Scan) => SCANS[name].metres;
/** Multiply a scan by this and it averages to white, so any tint can go on top. */
export function levelled(name: Scan) {
  const c = new THREE.Color(SCANS[name].mean);
  return c.setRGB(1 / c.r, 1 / c.g, 1 / c.b);
}
