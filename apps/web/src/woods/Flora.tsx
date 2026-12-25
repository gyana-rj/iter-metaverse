import { LAMPS } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { use, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { type Quality, set, isDark, useStore } from '../store.ts';
import { air, picture } from './air.ts';
import { lampLit } from './wild.ts';
import { type Band, type Sheets, woodsMaterial } from './leaves.ts';
import { type Plan, type Spot, planting } from './planting.ts';

/** Built by assets/blender/woods/build.py. Each model comes near, `_far`, and, for trees, as a flat `_card`. */
export const URL = `${import.meta.env.BASE_URL}models/woods.glb`;
const CELL = 24, TREES = new Set(['pine', 'pine_old', 'spruce', 'spruce_young', 'dead_tree', 'giant', 'broad_a', 'broad_b']);
/** How far away each small thing is still drawn. Anything not named here is a tree or a building. */
const REACH: Record<string, number> = { fern: 34, grass_tuft: 30, pine_cone: 11, roots: 32, meadow_bush: 60, autumn_bush: 75, rock_a: 70, rock_b: 70, log: 80, bank_rail: 80, path_lamp: 90, path_lamp_glass: 90 };
const STILL = new Set(['rock_a', 'rock_b', 'log', 'roots', 'hut', 'footbridge', 'bank_rail', 'path_lamp', 'path_lamp_glass', 'woods_gate', 'pine_cone']);
const LOW_DROPS = new Set(['fern', 'pine_cone', 'grass_tuft']);
/** Where the full model gives way to the simple one, and the simple one to the flat picture. */
const LEVELS: Record<Quality, readonly [number, number]> = { high: [25, 60], balanced: [16, 42], low: [9, 34] };
const FADE = 0.09; // share of a distance over which one level turns into the next

interface Level { mesh: THREE.InstancedMesh; band: { value: THREE.Vector4 }; card: boolean }
interface Kind { name: string; matrices: Float32Array; flat: Float32Array | null; spots: Spot[]; cells: { x: number; y: number; z: number; start: number; end: number; away: number }[]; levels: Level[] }

function build(plan: Plan, nodes: Record<string, THREE.Object3D>, sheets: Sheets) {
  const group = new THREE.Group(), glass = new THREE.MeshBasicMaterial();
  const kinds = Object.entries(plan).map(([name, list]): Kind => {
    const key = (s: Spot) => Math.floor(s.x / CELL) * 4096 + Math.floor(s.z / CELL) + 2048;
    const spots = [...list].sort((a, b) => key(a) - key(b)), cells: Kind['cells'] = [];
    spots.forEach((s, i) => {
      const last = cells.at(-1), x = (Math.floor(s.x / CELL) + 0.5) * CELL, z = (Math.floor(s.z / CELL) + 0.5) * CELL;
      if (last && last.x === x && last.z === z) last.end = i + 1;
      else cells.push({ x, y: s.y, z, start: i, end: i + 1, away: 0 });
    });
    const o = new THREE.Object3D(), tree = TREES.has(name), matrices = new Float32Array(spots.length * 16), flat = tree ? new Float32Array(spots.length * 16) : null;
    spots.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.scale.setScalar(s.scale);
      o.rotation.y = 0;
      o.updateMatrix();
      if (flat) o.matrix.toArray(flat, i * 16);
      o.rotation.y = s.yaw;
      o.updateMatrix();
      o.matrix.toArray(matrices, i * 16);
    });
    const levels = ['', '_far', ...(tree ? ['_card'] : [])].map((suffix, i): Level => {
      const band = { value: new THREE.Vector4() }, card = i === 2;
      const mesh = new THREE.InstancedMesh((nodes[name + suffix] as THREE.Mesh).geometry, name.endsWith('_glass') ? glass : woodsMaterial(sheets, { cracks: i === 0, sway: !STILL.has(name) && !card, card }, band), spots.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // refill() already leaves out what is off screen
      mesh.count = 0;
      group.add(mesh);
      return { mesh, band, card };
    });
    return { name, matrices, flat, spots, cells, levels };
  });
  return { group, kinds, glass };
}

/** Which levels of a model are drawn at which distances. */
function bands(name: string, quality: Quality, night: boolean): Band[] {
  const [near, mid] = LEVELS[quality].map((d) => d * (night ? 0.9 : 1)) as [number, number], reach = (REACH[name] ?? 0) * { high: 1, balanced: 0.8, low: 0.6 }[quality], at = (d: number) => [d * (1 - FADE), d * (1 + FADE)] as const;
  if (quality === 'low' && LOW_DROPS.has(name)) return [[-2, -1, -2, -1], [-2, -1, -2, -1]];
  if (TREES.has(name)) return [[-2, -1, ...at(near)], [...at(near), ...at(mid)], [...at(mid), 990, 999]];
  const split = reach ? Math.min(reach * (quality === 'high' ? 0.45 : 0.36), near) : near * 1.4;
  return [[-2, -1, ...at(split)], [...at(split), ...(reach ? ([reach * 0.8, reach] as const) : ([400, 401] as const))]];
}

const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1), gaze = new THREE.Vector3();

/** Copies the matrices of everything in sight into the right meshes. `haze` is how far the fog lets you see. */
function refill(kinds: Kind[], camera: THREE.Camera, haze: number) {
  const { x, z } = camera.position;
  for (const { name, matrices, flat, spots, cells, levels } of kinds) {
    const counts = levels.map(() => 0), last = Math.min(haze, levels.at(-1)!.band.value.w) + 1;
    // Nearest first, so that what stands behind is not shaded for nothing.
    for (const c of cells) c.away = Math.hypot(c.x - x, c.z - z);
    cells.sort((a, b) => a.away - b.away);
    for (const c of cells) {
      if (c.away - CELL * 0.71 > last) break;
      ball.center.set(c.x, c.y + 6, c.z);
      ball.radius = flat ? 30 : 21;
      if (!frustum.intersectsSphere(ball)) continue;
      for (let i = c.start; i < c.end; i++) {
        const s = spots[i]!, d = Math.hypot(s.x - x, s.z - z);
        if (d > last || (name === 'path_lamp_glass' && lampLit(s.x, s.z) < 0.5)) continue; // a lamp that has gone out
        for (let l = 0; l < levels.length; l++) {
          const { mesh, band, card } = levels[l]!, b = band.value;
          if (d < b.x - 0.6 || d > b.w + 0.6) continue;
          const to = mesh.instanceMatrix.array as Float32Array, from = card ? flat! : matrices, n = counts[l]!++ * 16;
          for (let k = 0; k < 16; k++) to[n + k] = from[i * 16 + k]!;
        }
      }
    }
    levels.forEach(({ mesh }, l) => {
      mesh.count = counts[l]!;
      mesh.visible = mesh.count > 0;
      if (!mesh.count) return;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}

let sheetsOnce: Promise<Sheets> | undefined;
/** All pictures at once, asked for again on the next visit if one of them failed. */
export function loadSheets() {
  sheetsOnce ??= Promise.all([picture('woods-leaves'), picture('bark'), picture('bark-n', false), picture('woods-far')]).then(([leaves, bark, barkNormal, far]) => ({ leaves, bark, barkNormal, far }));
  sheetsOnce.catch(() => { sheetsOnce = undefined; });
  return sheetsOnce;
}

/** Trees, plants, rocks and buildings. */
export function Flora() {
  const { nodes } = useGLTF(URL, false, false), sheets = use(loadSheets()); // no Draco or Meshopt: drei would fetch the decoder from a CDN
  const quality = useStore((s) => s.quality), woods = useStore((s) => s.woods), evening = useStore(isDark);
  const { group, kinds, glass } = useMemo(() => build(planting(), nodes, sheets), [nodes, sheets]);
  const seen = useMemo(() => ({ x: NaN, z: NaN, gaze: new THREE.Vector3(), haze: 0, out: 0 }), []);
  useEffect(() => {
    for (const k of kinds) bands(k.name, quality, evening).forEach((b, i) => k.levels[i]!.band.value.set(...b));
    seen.x = NaN;
  }, [kinds, quality, evening, seen]);
  useEffect(() => { set({ woodsReady: true }); return () => set({ woodsReady: false }); }, []);
  useFrame(({ camera, scene }) => {
    if (!woods) return;
    glass.color.set('#ffb15c').multiplyScalar(0.25 + 2.6 * air.night.value);
    // Where the fog hides 98 of 100 parts, nothing more needs drawing. In the dark that comes sooner.
    const haze = Math.min(230, (2.55 - 0.75 * air.night.value) / ((scene.fog as THREE.FogExp2 | null)?.density ?? 0.03));
    const out = LAMPS.reduce((n, l) => n + Number(lampLit(l.x, l.z) < 0.5), 0);
    camera.getWorldDirection(gaze);
    if (Math.hypot(camera.position.x - seen.x, camera.position.z - seen.z) < 0.4 && gaze.dot(seen.gaze) > 0.9996 && Math.abs(haze - seen.haze) < 3 && out === seen.out) return;
    Object.assign(seen, { x: camera.position.x, z: camera.position.z, haze, out });
    seen.gaze.copy(gaze);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(view.multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse));
    refill(kinds, camera, haze);
  }, -0.4);
  return <primitive object={group} />;
}
