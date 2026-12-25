import { CAMP, CAMP_ITEMS, GUITAR_REST, LIGHT_TREES } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { use, useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { me, remotes } from '../net.ts';
import { useStore } from '../store.ts';
import { loadSheets } from '../woods/Flora.tsx';
import { air } from '../woods/air.ts';
import { woodsMaterial } from '../woods/leaves.ts';
import { HEARTH, burn, fire, flames, halos, smoke, sparks } from './fire.ts';
import { hush, listen } from './sound.ts';

/** Built by assets/blender/camp/build.py. */
export const CAMP_URL = `${import.meta.env.BASE_URL}models/camp.glb`;
const SPAN = 12, SAG = 0.75, BULBS = 13, ROPE_UP = 3.35, WARM = '#ff9a4a';
/** The string lights run from tree to tree, all the way round. */
const SPANS = LIGHT_TREES.map((a, i) => { const b = LIGHT_TREES[(i + 1) % LIGHT_TREES.length]!; return { x: a.x - CAMP.x, z: a.z - CAMP.z, long: Math.hypot(b.x - a.x, b.z - a.z), yaw: Math.atan2(-(b.z - a.z), b.x - a.x) }; });
const o = new THREE.Object3D(), LIT = new THREE.Color(3, 1.75, 0.75);
const placed = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw: number, stretch = 1) => {
  o.position.set(x, y, z);
  o.rotation.set(0, yaw, 0);
  o.scale.set(stretch, 1, 1);
  o.updateMatrix();
  return g.clone().applyMatrix4(o.matrix);
};

/** The fire's one real light. It exists only at night, when it is wanted: every light costs time in every pixel. */
export function Firelight() {
  const evening = useStore((s) => s.evening), light = useRef<THREE.PointLight>(null);
  useEffect(() => hush, []);
  useFrame(({ clock, camera }, dt) => {
    burn(Math.min(dt, 0.1), clock.elapsedTime);
    listen(camera);
    if (light.current) light.current.intensity = 11 * fire.light * air.night.value;
  });
  return evening && <pointLight ref={light} position={[CAMP.x, CAMP.y + 1.05, CAMP.z]} color={WARM} intensity={0} distance={26} decay={0.85} />;
}

export function Campsite() {
  const { nodes } = useGLTF(CAMP_URL, false, false), sheets = use(loadSheets());
  const group = useRef<THREE.Group>(null), logs = useRef<THREE.InstancedMesh>(null), guitar = useRef<THREE.InstancedMesh>(null);
  const made = useMemo(() => {
    const shape = (name: string) => (nodes[name] as THREE.Mesh).geometry;
    const still = mergeGeometries([
      ...CAMP_ITEMS.map((i) => placed(shape(i.model), i.dx, i.up ?? 0, i.dz, i.yaw)), placed(shape('fire_logs'), 0, 0, 0, 0),
      ...SPANS.map((s) => placed(shape('string_rope'), s.x, ROPE_UP, s.z, s.yaw, s.long / SPAN)),
    ]);
    const bulbs = mergeGeometries(SPANS.map((s) => placed(shape('string_bulbs'), s.x, ROPE_UP, s.z, s.yaw, s.long / SPAN)));
    const dots = SPANS.flatMap((s) => Array.from({ length: BULBS }, (_, k) => { const t = (k + 0.5) / BULBS; return [s.x + Math.cos(s.yaw) * s.long * t, ROPE_UP - SAG * 4 * t * (1 - t) - 0.1, s.z - Math.sin(s.yaw) * s.long * t, 0.75] as const; }));
    const wood = woodsMaterial(sheets, {}, { value: new THREE.Vector4(-2, -1, 80, 95) });
    // One copy, because the material of the woods works on copies.
    const solid = new THREE.InstancedMesh(still, wood, 1);
    solid.setMatrixAt(0, new THREE.Matrix4().makeTranslation(...HEARTH)); // it fades by where its copy stands
    return {
      solid, wood, bulbs, coals: shape('fire_coals'), log: shape('fire_log'), guitar: shape('guitar'), coal: new THREE.MeshBasicMaterial({ vertexColors: true }), bulb: new THREE.MeshBasicMaterial(),
      flames: flames(), smoke: smoke(), sparks: sparks(), halo: halos([[0, 1.1, 0, 9], ...dots], { value: new THREE.Color('#ffb35a') }),
    };
  }, [nodes, sheets]);
  useEffect(() => () => {
    for (const { g, m } of [made.flames, made.smoke, made.sparks, made.halo]) { g.dispose(); m.dispose(); }
    for (const d of [made.solid.geometry, made.bulbs, made.wood, made.coal, made.bulb]) d.dispose();
  }, [made]);
  useEffect(() => {
    o.position.set(GUITAR_REST.x, CAMP.y + 0.37, GUITAR_REST.z);
    o.rotation.set(0, Math.PI - 0.35, -0.2);
    o.scale.setScalar(1);
    o.updateMatrix();
    guitar.current!.setMatrixAt(0, o.matrix);
    guitar.current!.instanceMatrix.needsUpdate = true;
    guitar.current!.computeBoundingSphere(); // or it is left out as if it stood at the origin
  }, [made]);
  useFrame(({ camera }) => {
    const away = Math.hypot(camera.position.x - CAMP.x, camera.position.z - CAMP.z), n = air.night.value;
    group.current!.visible = away < 95;
    made.solid.visible = away < 85;
    made.coal.color.setRGB(1.3, 0.2, 0.018).multiplyScalar(0.55 + 0.75 * fire.light);
    made.bulb.color.setRGB(0.3, 0.28, 0.23).lerp(LIT, n);
    made.halo.m.uniforms.glow!.value = fire.light;
    let k = 0;
    for (const b of [me, ...remotes.values()]) {
      if (b.held !== 'log' || b.y < -50) continue;
      // Across both arms, in front of the chest.
      o.position.set(b.x + Math.sin(b.yaw) * 0.36, b.y + 1.06, b.z + Math.cos(b.yaw) * 0.36);
      o.rotation.set(0, b.yaw, 0.06);
      o.scale.setScalar(1);
      o.updateMatrix();
      logs.current!.setMatrixAt(k++, o.matrix);
    }
    logs.current!.count = k;
    logs.current!.visible = k > 0;
    logs.current!.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <group ref={group} position={HEARTH}>
        <mesh geometry={made.coals} material={made.coal} />
        <mesh geometry={made.bulbs} material={made.bulb} />
        <mesh geometry={made.flames.g} material={made.flames.m} frustumCulled={false} renderOrder={9} />
        <mesh geometry={made.sparks.g} material={made.sparks.m} frustumCulled={false} renderOrder={9} />
        <mesh geometry={made.smoke.g} material={made.smoke.m} frustumCulled={false} renderOrder={8} />
        <mesh geometry={made.halo.g} material={made.halo.m} frustumCulled={false} renderOrder={10} />
      </group>
      <primitive object={made.solid} />
      <instancedMesh ref={guitar} args={[made.guitar, made.wood, 1]} />
      <instancedMesh ref={logs} args={[made.log, made.wood, 60]} frustumCulled={false} />
    </>
  );
}
