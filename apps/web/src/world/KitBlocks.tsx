import type { Building } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { Sign, piers, stairhead } from './Buildings.tsx';
import { FLOOR, LOOKS } from './facades.ts';
import { flatPolygon, merge, onWall, tiledBox, tint } from './geo.ts';
import { UPSTAND, lit, planWalls, type Placed, type Tower } from './kitPlan.ts';
import { levelled, metresPerTile, scan, scanNormals } from './textures.ts';

const URL = `${import.meta.env.BASE_URL}models/building-kit.glb`;
const NEAR = 38, CHECK_EVERY = 0.3; // metres, seconds
const WARM = ['#ffb45e', '#ffc98a', '#f2a850'], TRIM = '#e6e1d5', ROOF = '#a8a296';

interface Item { name: string; matrix: THREE.Matrix4; wall: string; lit: boolean }

function layout(list: readonly Building[]) {
  const shell: THREE.BufferGeometry[] = [], items: Item[] = [], signs: { text: string; x: number; y: number; z: number; yaw: number }[] = [];
  for (const b of list) {
    const wall = LOOKS[b.style].wall, towerColor = LOOKS[b.style].accent ?? TRIM;
    const place = (p: Placed, f: { x: number; z: number; yaw: number }, on = false, color = wall) => {
      const s = Math.sin(f.yaw), c = Math.cos(f.yaw);
      items.push({ name: p.part, wall: color, lit: on, matrix: new THREE.Matrix4().makeRotationY(f.yaw).scale(new THREE.Vector3(p.wide, 1, 1)).setPosition(f.x + c * p.side + s * p.out, p.y, f.z - s * p.side + c * p.out) });
    };
    const blocks = piers(b), towers = blocks.map(({ side, w, d }): Tower => ({ side, w, face: 0.1 + d / 2 }));
    planWalls(b, towers).forEach(({ frame, front, holes, parts }, n) => {
      const { len } = frame, top = b.height + UPSTAND, plane = new THREE.Shape([new THREE.Vector2(-len / 2, 0), new THREE.Vector2(len / 2, 0), new THREE.Vector2(len / 2, top), new THREE.Vector2(-len / 2, top)]);
      for (const h of holes) plane.holes.push(new THREE.Path([new THREE.Vector2(h.x0, h.y0), new THREE.Vector2(h.x0, h.y1), new THREE.Vector2(h.x1, h.y1), new THREE.Vector2(h.x1, h.y0)]));
      shell.push(tint(onWall(new THREE.ShapeGeometry(plane), frame), wall));
      shell.push(tint(onWall(tiledBox(len, UPSTAND, 0.18, 0, b.height + UPSTAND / 2, -0.1, 1, 1), frame), wall));
      if (len > 1) for (let f = 1; f < b.levels; f++) shell.push(tint(onWall(tiledBox(len + 0.12, 0.14, 0.1, 0, f * FLOOR - 0.07, 0.03, 1, 1), frame), TRIM));
      for (const p of parts) place(p, frame, lit(n, p), p.part === 'stair' ? towerColor : wall);
      if (front && b.kind !== 'academic') {
        const out = 0.88, s = Math.sin(frame.yaw), c = Math.cos(frame.yaw);
        signs.push({ text: b.kind === 'ladies' ? `LADIES HOSTEL ${b.label}` : b.label, x: frame.x + s * out, y: FLOOR + 0.2, z: frame.z + c * out, yaw: frame.yaw });
      }
    });
    for (const t of blocks) {
      shell.push(tint(onWall(tiledBox(t.w, t.h, t.d, 0, t.h / 2, 0, 1, 1), { x: t.x, z: t.z, yaw: b.sign.yaw }), towerColor));
      for (const s of [-1, 1]) place({ part: 'parapet', side: (s * (t.w + 0.18)) / 4, y: t.h, out: t.d / 2, wide: (t.w + 0.18) / 4 }, { x: t.x, z: t.z, yaw: b.sign.yaw }, false, towerColor);
    }
    shell.push(tint(flatPolygon(b.polygon, b.height), ROOF));
    const [x0, z0, x1, z1] = b.boxes[0]!, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, head = stairhead(b);
    shell.push(tint(tiledBox(head.w, head.h, head.d, cx, b.height + head.h / 2, cz, 1, 1), wall), tint(tiledBox(head.w + 0.4, 0.16, head.d + 0.4, cx, b.height + head.h + 0.08, cz, 1, 1), TRIM));
    for (const s of [-1, 1]) place({ part: 'water_tank', side: 0, y: b.height, out: 0, wide: 1 }, { x: cx + s * (x1 - x0) * 0.32, z: cz, yaw: s });
  }
  return { shell: merge(shell), items, signs };
}

/** Plaster in metres, with splashed earth at the foot of the wall and faint streaks under every ledge. */
function plasterMaterial(high: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
  m.customProgramCacheKey = () => `kit-plaster-${high}`;
  if (high) {
    m.normalMap = scanNormals('plaster');
    m.normalScale.set(0.5, 0.5);
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { plaster: { value: scan('plaster') }, level: { value: levelled('plaster') }, earth: { value: new THREE.Color('#8f7657') } });
    const tile = metresPerTile('plaster').toFixed(2);
    shader.vertexShader = `varying vec3 vPlace; varying float vUpright; varying vec2 vMetres;\n${shader.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMetres = uv;${high ? `\nvNormalMapUv = uv / ${tile};` : ''}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position; vUpright = 1.0 - abs( normal.y );')}`;
    shader.fragmentShader = `varying vec3 vPlace; varying float vUpright; varying vec2 vMetres; uniform sampler2D plaster; uniform vec3 level; uniform vec3 earth;\n${shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vMetres / ${tile};
      vec3 grain = texture2D( plaster, q ).rgb * level, broad = texture2D( plaster, q.yx * 0.17 ).rgb * level;
      diffuseColor.rgb *= mix( vec3( 1.0 ), grain, 0.7 ) * mix( vec3( 1.0 ), broad, 0.55 );
      float patchy = broad.g - 1.0, streak = texture2D( plaster, vec2( vMetres.x * 0.9, vMetres.y * 0.045 ) ).g * level.g - 1.0;
      float below = fract( vPlace.y / ${FLOOR.toFixed(1)} + 0.02 ); // 1 just under a ledge
      diffuseColor.rgb *= 1.0 - vUpright * smoothstep( 0.55, 1.0, below ) * clamp( 0.1 + streak * 1.6, 0.0, 0.3 );
      diffuseColor.rgb = mix( diffuseColor.rgb, earth, vUpright * 0.5 * smoothstep( 0.75, 0.0, vPlace.y + patchy * 1.6 ) );`)}`;
  };
  return m;
}

/**
 * Solid parts and glass in one material, so they share a draw call. The batch colour is the wall colour for solid
 * parts and the evening light for panes; its fourth number tells them apart. Vertex alpha says how much wall colour a part takes.
 */
function partMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }), glow = { value: 0 };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.glow = glow;
    shader.vertexShader = `varying vec4 vPane;\n${shader.vertexShader.replace('#include <color_vertex>', `
      vec4 own = getBatchingColor( getIndirectIndex( gl_DrawID ) );
      vColor = vec4( color.rgb * mix( vec3( 1.0 ), own.rgb, color.a * ( 1.0 - own.a ) ), 1.0 );
      vPane = vec4( own.rgb * own.a, own.a );`)}`;
    shader.fragmentShader = `varying vec4 vPane; uniform float glow;\n${shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, 0.12, vPane.a );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.35 * vPane.a;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vPane.rgb * glow;')
      // The scene dims reflections for walls and grass; glass shows them in full.
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance *= 1.0 + 1.5 * vPane.a;')}`;
  };
  return { material, glow };
}

/** One batch, so any number of parts costs a single draw call. */
function batch(items: readonly Item[], models: Record<string, THREE.BufferGeometry>) {
  const { material, glow } = partMaterial(), all = Object.values(models), color = new THREE.Color();
  const pieces = items.flatMap((i) => [{ ...i, model: i.name, pane: 0 }, ...(models[`${i.name}_glass`] ? [{ ...i, model: `${i.name}_glass`, pane: 1 }] : [])]);
  const mesh = new THREE.BatchedMesh(pieces.length, all.reduce((n, g) => n + g.getAttribute('position').count, 0), all.reduce((n, g) => n + g.index!.count, 0), material);
  const ids = Object.fromEntries(Object.entries(models).map(([name, g]) => [name, mesh.addGeometry(g)]));
  const placed = pieces.map(({ model, pane, matrix, wall, lit: on }, n) => {
    const id = mesh.addInstance(ids[model]!);
    color.set(pane ? (on ? WARM[n % WARM.length]! : '#000000') : wall);
    if (pane && model === 'stair_glass') color.multiplyScalar(0.35); // a whole tower at room strength outshines the lamps
    mesh.setMatrixAt(id, matrix);
    mesh.setColorAt(id, new THREE.Vector4(color.r, color.g, color.b, pane));
    return { id, x: matrix.elements[12], z: matrix.elements[14], near: ids[model]!, far: ids[`${model}_far`], hides: model === 'grille', close: true };
  });
  mesh.sortObjects = false;
  return { mesh, placed, glow };
}

/** Buildings assembled from the Blender kit. Everything is placed from their outline, so they can be moved like the others. */
export function KitBlocks({ list }: { list: readonly Building[] }) {
  const evening = useStore((s) => s.evening), high = useStore((s) => s.quality === 'high');
  const { nodes } = useGLTF(URL, false, false); // no Draco or Meshopt: drei would fetch the decoder from a CDN
  const g = useMemo(() => layout(list), [list]);
  const kit = useMemo(() => {
    const models = Object.fromEntries(Object.values(nodes).filter((n): n is THREE.Mesh => 'isMesh' in n).map((n) => [n.name, n.geometry]));
    return batch(g.items, models);
  }, [g, nodes]);
  const plaster = useMemo(() => plasterMaterial(high), [high]);
  useEffect(() => () => plaster.dispose(), [plaster]);
  useEffect(() => () => { kit.mesh.dispose(); (kit.mesh.material as THREE.Material).dispose(); }, [kit]);
  const next = useRef(0);
  useFrame(({ clock, camera }) => {
    kit.glow.value = evening ? 0.75 : 0;
    if (clock.elapsedTime < next.current) return;
    next.current = clock.elapsedTime + CHECK_EVERY;
    const { mesh, placed } = kit;
    for (const p of placed) {
      // The gap between the two limits stops parts from flickering at the edge.
      const close = Math.hypot(p.x - camera.position.x, p.z - camera.position.z) < (p.close ? NEAR + 3 : NEAR);
      if (close === p.close) continue;
      p.close = close;
      if (p.far !== undefined) mesh.setGeometryIdAt(p.id, close ? p.near : p.far);
      else if (p.hides) mesh.setVisibleAt(p.id, close);
    }
  });
  return (
    <group>
      <mesh geometry={g.shell} material={plaster} castShadow receiveShadow />
      <primitive object={kit.mesh} castShadow receiveShadow />
      {g.signs.map((s) => <Sign key={s.text} {...s} bg="#2c5a9c" width={3} height={0.8} />)}
    </group>
  );
}
