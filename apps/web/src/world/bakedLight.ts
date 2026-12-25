import { AREAS, BUILDINGS, type Building, GATE } from '@iter/shared';
import * as THREE from 'three';
import { type Frame, wallFrames } from './geo.ts';

/**
 * Light baked by scripts/bake-light.mjs for the ground and walls round OYO Garden and the Main Gate: one 1K picture per place.
 * Colour is how much sky light arrives, bounces included, against the same surface in the open: 1 changes nothing.
 * Alpha, from a half up, is the sunlight that bounces off what the day's sun hits. The sun itself is not in it: the moving shadow does that.
 */
export const SIZE = 1024, RANGE = 1.5, BOUNCE = 0.25; // the brightest values the picture can hold
const PAD = 4, FEATHER = 4, WALL_TOP = 0.55;
export interface LitWall { b: Building; f: Frame; h: number; u: number; v: number }
export interface Place { name: string; x0: number; z0: number; x1: number; z1: number; scale: number; u: number; v: number; walls: LitWall[] }

/** Packs the ground and every wall that faces it into one picture, as large as they fit. The layout decides it all, so a moved building only needs a new bake. */
function place(name: string, x0: number, z0: number, x1: number, z1: number): Place {
  const walls = BUILDINGS.flatMap((b) => wallFrames(b).filter((f) => f.len > 3 && f.x > x0 - 3 && f.x < x1 + 3 && f.z > z0 - 3 && f.z < z1 + 3).map((f): LitWall => ({ b, f, h: b.height + WALL_TOP, u: 0, v: 0 })));
  const ground = { w: x1 - x0, h: z1 - z0, u: 0, v: 0 }, rects = [ground, ...walls.map((wall) => ({ w: wall.f.len, h: wall.h, wall, u: 0, v: 0 })).sort((a, b) => b.h - a.h)];
  for (let scale = 16; scale > 2; scale -= 0.25) {
    let x = 0, y = 0, shelf = 0, fits = true;
    for (const r of rects) {
      const w = Math.ceil(r.w * scale) + PAD * 2, h = Math.ceil(r.h * scale) + PAD * 2;
      if (x + w > SIZE) { x = 0; y += shelf; shelf = 0; }
      r.u = x + PAD;
      r.v = y + PAD;
      x += w;
      shelf = Math.max(shelf, h);
      fits &&= w <= SIZE && y + h <= SIZE;
    }
    if (!fits) continue;
    for (const r of rects) if ('wall' in r) Object.assign(r.wall as LitWall, { u: r.u, v: r.v });
    return { name, x0, z0, x1, z1, scale, u: ground.u, v: ground.v, walls };
  }
  throw new Error(`The walls round ${name} do not fit one picture`);
}
const garden = AREAS.find((a) => a.kind === 'garden')!.polygon, xs = garden.map((p) => p[0]), zs = garden.map((p) => p[1]);
export const PLACES: readonly Place[] = [
  place('garden', Math.min(...xs) - 5, Math.min(...zs) - 5, Math.max(...xs) + 5, Math.max(...zs) + 5),
  place('gate', GATE.x - 22, GATE.z - 22, GATE.x + 28, GATE.z + 22),
];

type Lit = readonly [u: number, v: number, place: number];
const NONE: Lit = [0, 0, -1];
/** The lit wall that a point on or just in front of it belongs to; of two at a corner, the one it faces most. */
function wallAt(x: number, y: number, z: number, nx: number, nz: number) {
  let best: { p: Place; i: number; w: LitWall } | undefined, score = -0.5;
  PLACES.forEach((p, i) => {
    for (const w of p.walls) {
      const s = Math.sin(w.f.yaw), c = Math.cos(w.f.yaw), dx = x - w.f.x, dz = z - w.f.z, out = dx * s + dz * c, along = dx * c - dz * s, facing = nx * s + nz * c;
      if (out < -0.35 || out > 1.8 || Math.abs(along) > w.f.len / 2 + 0.3 || y > w.h + 0.8 || facing <= score) continue;
      score = facing;
      best = { p, i, w };
    }
  });
  return best;
}
/** The second set of picture positions: which place's picture holds the light of a wall point, and where. */
const spot = ({ p, i, w }: { p: Place; i: number; w: LitWall }, x: number, y: number, z: number): Lit => {
  const along = (x - w.f.x) * Math.cos(w.f.yaw) - (z - w.f.z) * Math.sin(w.f.yaw) + w.f.len / 2;
  return [(w.u + Math.min(Math.max(along, 0), w.f.len) * p.scale) / SIZE, (w.v + (w.h - Math.min(Math.max(y, 0), w.h)) * p.scale) / SIZE, i];
};
export function wallLight(x: number, y: number, z: number, nx = 0, nz = 0): Lit {
  const at = wallAt(x, y, z, nx, nz);
  return at ? spot(at, x, y, z) : NONE;
}
/** Adds that set to a geometry in world metres. Each triangle picks one wall, so none is torn at a corner. Roofs keep the open sky. */
export function lightUvs<G extends THREE.BufferGeometry>(g: G): G {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), out = new Float32Array(p.count * 3), corners = g.index?.count ?? p.count;
  for (let i = 0; i < corners; i += 3) {
    const t = [0, 1, 2].map((k) => g.index?.getX(i + k) ?? i + k), mid = (a: 'getX' | 'getY' | 'getZ') => t.reduce((sum, k) => sum + p[a](k), 0) / 3;
    const at = n.getY(t[0]!) > 0.9 && mid('getY') > 9 ? undefined : wallAt(mid('getX'), mid('getY'), mid('getZ'), n.getX(t[0]!), n.getZ(t[0]!));
    for (const k of t) out.set(at ? spot(at, p.getX(k), p.getY(k), p.getZ(k)) : NONE, k * 3);
  }
  return g.setAttribute('light', new THREE.BufferAttribute(out, 3));
}

const pictures = PLACES.map((p) => {
  const t = new THREE.Texture();
  t.flipY = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return { t, file: `${import.meta.env?.BASE_URL ?? '/'}light/${p.name}.webp`, ready: { value: 0 } };
});
let asked = false;
/** 0 until a picture has arrived, and for good if it never does: the old painted shade then stays. */
function load() {
  if (asked) return;
  asked = true;
  for (const p of pictures) new THREE.ImageLoader().load(p.file, (image) => { p.t.image = image; p.t.needsUpdate = true; p.ready.value = 1; }, undefined, () => console.warn(`${p.file} did not load; keeping the painted shade`));
}
/** Towards the day's sun. The bake uses it too. */
export const DAY_SUN = [-0.8, 0.5, -0.36] as const;
/** The day's sun as it bounces about. Lighting.tsx sets it, and it is black in the evening, when the sun stands elsewhere. */
export const sunBounce = { value: new THREE.Color(0, 0, 0) };

const at = (p: Place) => `vec4( ${[p.x0, p.z0, p.x1, p.z1].map((n) => n.toFixed(3)).join(', ')} )`;
const onPicture = (p: Place, corner: string) => `( p - ${corner}.xy ) * ${(p.scale / SIZE).toFixed(7)} + vec2( ${(p.u / SIZE).toFixed(7)}, ${(p.v / SIZE).toFixed(7)} )`;
const PARS = `uniform sampler2D light0; uniform sampler2D light1; uniform float lit0; uniform float lit1; uniform vec3 sunBounce;
  vec4 readLight( vec4 t ) { return vec4( t.rgb * ${RANGE.toFixed(2)}, max( t.a * 2.0 - 1.0, 0.0 ) * ${(BOUNCE * Math.PI).toFixed(4)} ); }`;
/** Baked light of the ground at a place on the map, fading out at the edge of the picture. \`w\` is how much of it counts. */
const GROUND = `vec4 groundLight( vec2 p, out float w ) {
    const vec4 a = ${at(PLACES[0]!)}, b = ${at(PLACES[1]!)};
    vec2 da = min( p - a.xy, a.zw - p ), db = min( p - b.xy, b.zw - p );
    float wa = min( da.x, da.y ), wb = min( db.x, db.y );
    vec4 l = vec4( 1.0, 1.0, 1.0, 0.0 );
    w = 0.0;
    if ( wa > 0.0 ) { w = min( wa * ${(1 / FEATHER).toFixed(3)}, 1.0 ) * lit0; l = readLight( texture2D( light0, ${onPicture(PLACES[0]!, 'a')} ) ); }
    else if ( wb > 0.0 ) { w = min( wb * ${(1 / FEATHER).toFixed(3)}, 1.0 ) * lit1; l = readLight( texture2D( light1, ${onPicture(PLACES[1]!, 'b')} ) ); }
    return mix( vec4( 1.0, 1.0, 1.0, 0.0 ), l, w );
  }`;
/** Light of a wall, from the second set of picture positions. */
const WALL = `vec4 wallLight( vec3 l ) {
    if ( l.z < -0.5 ) return vec4( 1.0, 1.0, 1.0, 0.0 );
    return l.z < 0.5 ? mix( vec4( 1.0, 1.0, 1.0, 0.0 ), readLight( textureLod( light0, l.xy, LOD ) ), lit0 ) : mix( vec4( 1.0, 1.0, 1.0, 0.0 ), readLight( textureLod( light1, l.xy, LOD ) ), lit1 );
  }`;
/** Turns the ambient part of a standard material up or down. Goes after the environment has been added. */
const APPLY = `#include <lights_fragment_maps>
  irradiance = irradiance * baked.rgb + sunBounce * baked.a;
  iblIrradiance *= baked.rgb;
  radiance *= mix( 1.0, dot( baked.rgb, vec3( 0.333 ) ), 0.6 );`;

/** Adds baked light to a standard material. `ground` reads it by map position, `wall` by the \`light\` attribute, and \`part\` does so once per corner. */
export function addBakedLight(shader: THREE.WebGLProgramParametersWithUniforms, kind: 'ground' | 'wall' | 'part') {
  load();
  Object.assign(shader.uniforms, { light0: { value: pictures[0]!.t }, light1: { value: pictures[1]!.t }, lit0: pictures[0]!.ready, lit1: pictures[1]!.ready, sunBounce });
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', APPLY);
  if (kind === 'ground') {
    shader.vertexShader = `varying vec2 vOnMap;\n${shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvOnMap = ( modelMatrix * vec4( transformed, 1.0 ) ).xz + 0.2 * ( modelMatrix * vec4( normal, 0.0 ) ).xz; // the foot of a slab takes the light in front of it')}`;
    shader.fragmentShader = `varying vec2 vOnMap;\n${PARS}\n${GROUND}\n${shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat isBaked; vec4 baked = groundLight( vOnMap, isBaked );')}`;
  } else if (kind === 'wall') {
    shader.vertexShader = `attribute vec3 light; varying vec3 vLight;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light;')}`;
    shader.fragmentShader = `varying vec3 vLight;\n${PARS}\n${WALL.replaceAll('textureLod( light', 'texture2D( light').replaceAll(', LOD )', ' )')}\n${shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec4 baked = wallLight( vLight );')}`;
  } else {
    shader.vertexShader = `attribute vec3 light; varying vec4 vBaked;\n${PARS}\n${WALL.replaceAll('LOD', '1.5')}\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBaked = wallLight( light );')}`;
    shader.fragmentShader = `varying vec4 vBaked; uniform vec3 sunBounce;\n${shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nvec4 baked = vBaked;')}`;
  }
}
