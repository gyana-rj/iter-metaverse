import * as THREE from 'three';

export interface LabelStyle { bg?: string; fg?: string; sub?: string; subFg?: string; border?: string; maxWidth?: number; radius?: number; size?: number }
const FONT = `"Avenir Next", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`;

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Ctx = CanvasRenderingContext2D;
/** Fill colour for a relief canvas. All 0 to 1: height (1 stands proud), roughness (0 is a mirror), metalness (how strongly it reflects the sky). */
export const relief = (height: number, rough: number, metal = 0) => `rgb(${[height, rough, metal].map((v) => Math.round(v * 255)).join()})`;

/**
 * Colour plus matching relief, painted together and spread straight onto a standard material.
 * One relief texture feeds all three slots: three.js reads height from red, roughness from green and metalness from blue.
 */
export function surface(w: number, h: number, paint: (color: Ctx, relief: Ctx) => void) {
  let color!: Ctx;
  const map = canvasTexture(w, h, (c) => { color = c; });
  const detail = canvasTexture(w, h, (c) => paint(color, c), false);
  for (const t of [map, detail]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap: detail, roughnessMap: detail, metalnessMap: detail, roughness: 1, metalness: 1 };
}
export type Surface = ReturnType<typeof surface>;
/** Repeats every texture of a surface. */
export function repeat(s: Surface, u: number, v: number) {
  s.map.repeat.set(u, v);
  s.bumpMap.repeat.set(u, v);
  return s;
}
/** Same speckles every run. */
export function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Rounded text panel used for facade signs, nameplates, markers and speech bubbles. */
export function makeLabel(text: string, s: LabelStyle = {}) {
  const size = s.size ?? 56, pad = size * 0.45, max = s.maxWidth ?? 4000;
  const probe = document.createElement('canvas').getContext('2d')!;
  const main = `600 ${size}px ${FONT}`, small = `500 ${size * 0.6}px ${FONT}`;
  probe.font = main;
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && probe.measureText(`${last} ${word}`).width <= max) lines[lines.length - 1] = `${last} ${word}`;
    else {
      // Words longer than a line are broken by character.
      let rest = word;
      while (probe.measureText(rest).width > max) {
        let n = rest.length;
        while (n > 1 && probe.measureText(rest.slice(0, n)).width > max) n--;
        lines.push(rest.slice(0, n));
        rest = rest.slice(n);
      }
      lines.push(rest);
    }
  }
  let width = Math.max(...lines.map((l) => probe.measureText(l).width));
  probe.font = small;
  if (s.sub) width = Math.max(width, probe.measureText(s.sub).width);
  const w = Math.ceil(width + pad * 2), lh = size * 1.18;
  const h = Math.ceil(lines.length * lh + (s.sub ? size * 0.75 : 0) + pad * 0.9);
  const texture = canvasTexture(w, h, (c) => {
    c.fillStyle = s.bg ?? 'rgba(20,33,58,0.92)';
    c.beginPath();
    c.roundRect(2, 2, w - 4, h - 4, s.radius ?? size * 0.3);
    c.fill();
    if (s.border) {
      c.strokeStyle = s.border;
      c.lineWidth = 4;
      c.stroke();
    }
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = main;
    c.fillStyle = s.fg ?? '#efe9dc';
    lines.forEach((l, i) => c.fillText(l, w / 2, pad * 0.45 + lh * (i + 0.5)));
    if (s.sub) {
      c.font = small;
      c.fillStyle = s.subFg ?? '#f2b134';
      c.fillText(s.sub, w / 2, pad * 0.45 + lh * lines.length + size * 0.33);
    }
  });
  return { texture, aspect: w / h, lines: lines.length };
}
