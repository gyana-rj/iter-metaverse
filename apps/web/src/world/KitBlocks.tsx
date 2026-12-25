import { type Building, HALL } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useStore } from '../store.ts';
import { addBakedLight, lightUvs, wallLight } from './bakedLight.ts';
import { DETAILED, Sign } from './Buildings.tsx';
import { cafeteriaRooms, cafeteriaShell } from './Cafeteria.tsx';
import { designOf } from './designs.ts';
import { FLOOR, LOOKS } from './facades.ts';
import { flatPolygon, merge, onWall, tiledBox, tint, type Frame } from './geo.ts';
import { UPSTAND, isStair, lights, piers, planWalls, stairhead, type Hole, type Placed, type Tower } from './kitPlan.ts';
import { finish, plasterMaterial, type Finish } from './plaster.ts';
import { sketch } from './sketch.ts';

const URL = `${import.meta.env.BASE_URL}models/building-kit.glb`;
/** Metres at which parts get simpler, and at which a stretch of wall becomes one simple piece. */
const RANGE = { high: [38, 60], balanced: [20, 36], low: [10, 20] } as const;
const CHECK_EVERY = 0.3; // seconds
const CHUNK = 12; // metres of wall in one stretch
const ROOF = '#a8a296';

/** `at` is the stretch of wall the part belongs to: far away it is swapped for that stretch's sketch. */
interface Item { name: string; matrix: THREE.Matrix4; wall: string; glass: string; glow: number; at: number }
interface Stretch { x: number; z: number; geometry: THREE.BufferGeometry }
/** One building, so that whatever is off screen is skipped in one go. The first `walls` corners of the shell are its walls. */
interface Area { shell: THREE.BufferGeometry; walls: number; sketch: THREE.BufferGeometry }

/** A flat wall `len` long and `top` high with openings, facing +z. */
function pierced(len: number, y0: number, top: number, holes: readonly Hole[]) {
  const shape = new THREE.Shape([new THREE.Vector2(-len / 2, y0), new THREE.Vector2(len / 2, y0), new THREE.Vector2(len / 2, top), new THREE.Vector2(-len / 2, top)]);
  for (const h of holes) {
    const y = Math.max(h.y0, y0 + 0.01); // a hole may not touch the outline
    shape.holes.push(new THREE.Path([new THREE.Vector2(h.x0, y), new THREE.Vector2(h.x0, h.y1), new THREE.Vector2(h.x1, h.y1), new THREE.Vector2(h.x1, y)]));
  }
  return new THREE.ShapeGeometry(shape);
}

function layout(list: readonly Building[]) {
  const areas: Area[] = [], items: Item[] = [], stretches: Stretch[] = [], signs: { text: string; x: number; y: number; z: number; yaw: number; bg: string; width: number }[] = [];
  let shell: THREE.BufferGeometry[] = [];
  let first = 0;
  const close = () => {
    const walls = shell.reduce((n, g) => n + (g.index ?? g.getAttribute('position')).count, 0);
    const own = stretches.slice(first);
    for (const { x, z, geometry } of own) geometry.setAttribute('middle', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2).map((_, i) => (i % 2 ? z : x)), 2));
    // The sketches also go behind the walls: only the shadow pass draws that far. Its pixels are 7 to 14 cm wide, too coarse for real parts.
    for (const { geometry } of own) {
      const g = geometry.clone().deleteAttribute('middle');
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
      solid(g, ROOF);
    }
    first = stretches.length;
    areas.push({ shell: lightUvs(merge(shell)), walls, sketch: lightUvs(mergeGeometries(own.map((o) => o.geometry))) });
    shell = [];
  };
  const solid = (g: THREE.BufferGeometry, color: string, kind: Finish = 'plain') => shell.push(finish(tint(g, color), kind));
  const place = (p: Placed, f: { x: number; z: number; yaw: number }, wall: string, glass = '#ffffff', glow = 0, at = -1) => {
    const s = Math.sin(f.yaw), c = Math.cos(f.yaw);
    items.push({ name: p.part, wall: p.color ?? wall, glass: p.glass ?? glass, glow, at, matrix: new THREE.Matrix4().makeRotationY(f.yaw).scale(new THREE.Vector3(p.wide, p.high ?? 1, 1)).setPosition(f.x + c * p.side + s * p.out, p.y, f.z - s * p.side + c * p.out) });
  };
  /** Places a wall's parts, in stretches short enough to change detail on their own. */
  const dress = (frame: Frame, n: number, parts: readonly Placed[], colors: { wall: string; tower: string; glass: string }) => {
    const on = lights(n, parts), count = Math.max(1, Math.round(frame.len / CHUNK));
    const stretch = (p: Placed) => Math.min(count - 1, Math.max(0, Math.floor((p.side / frame.len + 0.5) * count)));
    for (let i = 0; i < count; i++) {
      const group = parts.filter((p) => stretch(p) === i);
      if (!group.length) continue;
      const side = ((i + 0.5) / count - 0.5) * frame.len, at = stretches.length;
      const drawn = group.map((p, k) => ({ ...p, color: p.color ?? (isStair(p.part) ? colors.tower : colors.wall), glass: p.glass ?? colors.glass, glow: on.has(p) ? (isStair(p.part) || p.part === 'glazing' ? 0.35 : 0.8 + (k % 3) * 0.1) : 0 }));
      stretches.push({ x: frame.x + Math.cos(frame.yaw) * side, z: frame.z - Math.sin(frame.yaw) * side, geometry: onWall(sketch(drawn), frame) });
      for (const p of drawn) place(p, frame, p.color, p.glass, p.glow, at);
    }
  };
  for (const b of list) {
    const d = designOf(b), hostel = b.kind === 'hostel' || b.kind === 'ladies';
    const blocks = piers(b), towers = blocks.map(({ side, w, d: deep }): Tower => ({ side, w, face: 0.1 + deep / 2 }));
    planWalls(b, towers).forEach(({ frame, front, holes, parts }, n) => {
      const { len } = frame;
      solid(onWall(pierced(len, 0, b.height + UPSTAND, holes), frame), d.wall, d.finish === 'plain' && !d.ledge ? 'stained' : d.finish);
      solid(onWall(tiledBox(len, UPSTAND, 0.18, 0, b.height + UPSTAND / 2, -0.1, 1, 1), frame), d.wall);
      if (len > 1 && d.ledge) for (let f = 1; f < b.levels; f++) solid(onWall(tiledBox(len + 0.12, 0.14, 0.1, 0, f * FLOOR - 0.07, 0.03, 1, 1), frame), d.trim);
      if (d.dado && len > 1) {
        // Painted strip along the foot of the wall, broken by the door.
        const doors = holes.filter((h) => h.y0 < 0.1).sort((p, q) => p.x0 - q.x0), stops = [-len / 2 - 0.03, ...doors.flatMap((h) => [h.x0 - 0.3, h.x1 + 0.3]), len / 2 + 0.03];
        for (let i = 0; i < stops.length; i += 2) if (stops[i + 1]! > stops[i]!) solid(onWall(tiledBox(stops[i + 1]! - stops[i]!, 0.8, 0.05, (stops[i]! + stops[i + 1]!) / 2, 0.4, 0.01, 1, 1), frame), d.dado, d.towerFinish);
      }
      dress(frame, n, b.label === HALL.block ? parts.filter((p) => p.part !== 'door') : parts, d); // the fee hall brings its own, open
      // On the wall's own frame: the sign can be a degree off, enough to bury the glazing.
      if (front) for (const t of blocks) {
        solid(onWall(tiledBox(t.w, t.h, t.d, t.side, t.h / 2, 0.1, 1, 1), frame), d.tower, d.towerFinish);
        for (const s of [-1, 1]) place({ part: 'parapet', side: t.side + (s * (t.w + 0.18)) / 4, y: t.h, out: 0.1 + t.d / 2, wide: (t.w + 0.18) / 4 }, frame, d.tower);
      }
      if (front && !DETAILED.has(b.label)) {
        const door = parts.find((p) => p.part === 'door')?.side ?? 0, over = parts.some((p) => p.part.startsWith('balcony') && p.y === FLOOR && Math.abs(p.side - door) < 1.5);
        const out = over ? 0.88 : 0.12, s = Math.sin(frame.yaw), c = Math.cos(frame.yaw);
        signs.push({ text: b.kind === 'ladies' ? `LADIES HOSTEL ${b.label}` : b.label, x: frame.x + c * door + s * out, y: FLOOR + (hostel ? 0.2 : 0.35), z: frame.z - s * door + c * out, yaw: frame.yaw, bg: b.kind === 'ladies' ? '#8f2f55' : '#2c5a9c', width: 3 });
      }
    });
    solid(flatPolygon(b.polygon, b.height), ROOF);
    const [x0, z0, x1, z1] = b.boxes[0]!, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, head = stairhead(b);
    solid(tiledBox(head.w, head.h, head.d, cx, b.height + head.h / 2, cz, 1, 1), d.wall);
    solid(tiledBox(head.w + 0.4, 0.16, head.d + 0.4, cx, b.height + head.h + 0.08, cz, 1, 1), d.trim);
    for (const s of [-1, 1]) place({ part: 'water_tank', side: 0, y: b.height, out: 0, wide: 1 }, { x: cx + s * (x1 - x0) * 0.32, z: cz, yaw: s }, d.wall);
    close();
  }
  // The Cafeteria has a shape of its own; the kit gives it panelled walls and windows behind the open corridors.
  const rooms = cafeteriaRooms(), white = LOOKS.panel.wall, bays = Math.round(rooms.len / 3.4), windows: Placed[] = [], holes: Hole[] = [];
  for (let f = 1; f < rooms.levels; f++) for (let i = 0; i < bays; i++) {
    const side = ((i + 0.5) / bays - 0.5) * rooms.len, y = f * FLOOR + 1;
    holes.push({ x0: side - 0.96, x1: side + 0.96, y0: y, y1: y + 1.5 });
    windows.push({ part: 'window', side, y, out: 0, wide: 1.2 }, { part: 'grille', side, y, out: 0, wide: 1.2 });
  }
  solid(cafeteriaShell(), white, 'panels');
  solid(onWall(pierced(rooms.len, FLOOR, rooms.levels * FLOOR, holes), rooms), white);
  dress(rooms, 0, windows, { wall: white, tower: white, glass: '#a9bccb' });
  close();
  return { areas, items, stretches, signs };
}

/**
 * Solid parts and glass in one material. `own` is the wall colour for solid parts and the tint for panes; its fourth number
 * is 0 for solids and 1 + the evening light for panes. Vertex alpha says how much wall colour a part takes. In the sketches,
 * where one piece holds both, 0.5 marks a dark pane and 0.75 a lit one; a stretch closer to `eye` than `reach` folds away.
 */
function partMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }), glow = { value: 0 }, eye = { value: new THREE.Vector2() }, reach = { value: 0 };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { glow, eye, reach });
    shader.vertexShader = `varying vec2 vPane;
      #ifdef USE_INSTANCING
        attribute vec4 own;
      #else
        const vec4 own = vec4( 1.0, 1.0, 1.0, 0.0 );
        attribute vec2 middle; uniform vec2 eye; uniform float reach;
      #endif\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifndef USE_INSTANCING
        transformed *= step( reach, distance( middle, eye ) );
      #endif`).replace('#include <color_vertex>', `
      float glass = step( 0.5, own.a ), drawn = step( 0.3, color.a ) * step( color.a, 0.9 );
      vColor = vec4( color.rgb * mix( vec3( 1.0 ), own.rgb, max( color.a, glass ) ), 1.0 );
      vPane = vec2( max( glass, drawn ), max( ( own.a - 1.0 ) * glass, 0.85 * drawn * step( 0.6, color.a ) ) );`)}`;
    shader.fragmentShader = `varying vec2 vPane; uniform float glow;\n${shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, 0.12, vPane.x );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.35 * vPane.x;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3( 1.0, 0.5, 0.15 ) * vPane.y * glow;')
      // The scene dims reflections for walls and grass; glass shows them in full.
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance *= 1.0 + 1.5 * vPane.x;')}`;
    addBakedLight(shader, 'part');
  };
  return { material, glow, eye, reach };
}

/** Every kind of part is drawn once for all its copies. (A BatchedMesh looks cheaper, but issues one draw per copy behind a single call.) */
function parts(items: readonly Item[], stretches: readonly Stretch[], models: Record<string, THREE.BufferGeometry>, material: THREE.Material) {
  const color = new THREE.Color(), kinds = new Map<string, { mesh: THREE.InstancedMesh; own: THREE.InstancedBufferAttribute; light: THREE.InstancedBufferAttribute }>();
  const pieces = items.flatMap((i) => [i.name, `${i.name}_glass`].filter((n) => models[n]).map((model) => {
    const pane = model.endsWith('_glass');
    color.set(pane ? i.glass : i.wall);
    // White glass keeps the model's own grey; a tint is lifted to show through it.
    if (pane && i.glass !== '#ffffff') color.multiplyScalar(1.5);
    return { model, far: models[`${model}_far`] ? `${model}_far` : model === 'grille' ? null : model, matrix: i.matrix, own: [color.r, color.g, color.b, pane ? 1 + i.glow : 0], light: wallLight(i.matrix.elements[12]!, i.matrix.elements[13]! + 1, i.matrix.elements[14]!, i.matrix.elements[8], i.matrix.elements[10]), at: stretches[i.at], x: i.matrix.elements[12]!, z: i.matrix.elements[14]!, shows: null as string | null };
  }));
  for (const name of new Set(pieces.flatMap((p) => [p.model, p.far]))) {
    if (!name) continue;
    const count = pieces.filter((p) => p.model === name || p.far === name).length, own = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), light = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const mesh = new THREE.InstancedMesh(models[name]!.clone().setAttribute('own', own).setAttribute('light', light), material, count);
    mesh.frustumCulled = false; // its copies stand all round the player
    mesh.receiveShadow = true;
    mesh.count = 0;
    kinds.set(name, { mesh, own, light });
  }
  /** Decides what shows from (x, z), and refills the lists only if that changed. */
  const update = (x: number, z: number, near: number, far: number) => {
    const away = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z);
    let changed = false;
    for (const p of pieces) {
      // The gap stops parts from flickering at the edge.
      const shows = away(p.at ?? p) >= far ? null : away(p) < near + (p.shows === p.model ? 3 : 0) ? p.model : p.far;
      if (shows !== p.shows) { p.shows = shows; changed = true; }
    }
    if (!changed) return;
    for (const { mesh } of kinds.values()) mesh.count = 0;
    for (const p of pieces) {
      if (!p.shows) continue;
      const { mesh, own, light } = kinds.get(p.shows)!;
      own.set(p.own, mesh.count * 4);
      light.set(p.light, mesh.count * 3);
      mesh.setMatrixAt(mesh.count++, p.matrix);
    }
    for (const { mesh, own, light } of kinds.values()) {
      mesh.visible = mesh.count > 0;
      for (const a of [mesh.instanceMatrix, own, light]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, mesh.count * a.itemSize);
        a.needsUpdate = true;
      }
    }
  };
  return { meshes: [...kinds.values()].map((k) => k.mesh), update };
}

/** Buildings assembled from the Blender kit. Everything is placed from their outline, so they can be moved like the others. */
export function KitBlocks({ list }: { list: readonly Building[] }) {
  const evening = useStore((s) => s.evening), quality = useStore((s) => s.quality), high = quality === 'high';
  const { nodes } = useGLTF(URL, false, false); // no Draco or Meshopt: drei would fetch the decoder from a CDN
  const g = useMemo(() => layout(list), [list]);
  const kit = useMemo(() => {
    const models = Object.fromEntries(Object.values(nodes).filter((n): n is THREE.Mesh => 'isMesh' in n).map((n) => [n.name, n.geometry]));
    const look = partMaterial();
    return { ...look, ...parts(g.items, g.stretches, models, look.material) };
  }, [g, nodes]);
  const plaster = useMemo(() => plasterMaterial(high), [high]);
  useEffect(() => () => plaster.dispose(), [plaster]);
  useEffect(() => () => { for (const m of kit.meshes) { m.geometry.dispose(); m.dispose(); } kit.material.dispose(); }, [kit]);
  const next = useRef(0);
  useFrame(({ clock, camera }) => {
    kit.glow.value = evening ? 0.75 : 0;
    if (clock.elapsedTime < next.current) return;
    next.current = clock.elapsedTime + CHECK_EVERY;
    const [near, far] = RANGE[quality], { x, z } = camera.position;
    kit.update(x, z, near, far);
    kit.eye.value.set(x, z);
    kit.reach.value = far;
  });
  return (
    <group>
      {g.areas.map(({ shell, walls }, i) => (
        <mesh key={i} geometry={shell} geometry-drawRange-count={walls} material={plaster} castShadow receiveShadow
          onBeforeShadow={() => { shell.setDrawRange(0, Infinity); }} onAfterShadow={() => { shell.setDrawRange(0, walls); }} />
      ))}
      {g.areas.map(({ sketch }, i) => <mesh key={i} geometry={sketch} material={kit.material} receiveShadow />)}
      {kit.meshes.map((m, i) => <primitive key={i} object={m} />)}
      {g.signs.map((s) => <Sign key={s.text} {...s} height={0.8} />)}
    </group>
  );
}
