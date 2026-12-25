import { HOURS, SHOPS, type Shop, type ShopId, fromShop, hourText } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type Body, angleDelta, me } from '../net.ts';
import { assemble, face, useKeepers } from '../players/model.ts';
import { still, step } from '../players/pose.ts';
import { Rig } from '../players/rig.ts';
import { useStore } from '../store.ts';
import { Loaded } from '../world/HeroGate.tsx';
import { makeBoards } from './boards.ts';
import { iceInShop, iceMaterial, lamps, time } from './ice.ts';
import { Goods } from './Goods.tsx';
import { useOpen } from './state.ts';
import { Sign } from '../world/Buildings.tsx';
import { KEEPERS, WORK } from './keepers.ts';
import { vapour } from './vapour.ts';

const URL = `${import.meta.env.BASE_URL}models/shops.glb`;
type Nodes = Record<string, THREE.Mesh>;
const useNodes = () => (useGLTF(URL, false, false) as unknown as { nodes: Nodes }).nodes; // no Draco or Meshopt: drei would fetch the decoder from a CDN
/** How far the full models are drawn, and how far off the keepers can be seen. */
const FULL = { high: 48, balanced: 30, low: 20 } as const, PEOPLE = 45, CLOSE = 9;

/** Reads the number baked into each vertex's fourth colour channel by assets/blender/shops.py: matt, steel or glossy, and how much lamplight falls there at night. */
const painted = (glow: { value: number }) => { const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: THREE.DoubleSide });
paint.onBeforeCompile = (shader) => {
  shader.uniforms.uLamps = glow;
  shader.vertexShader = `varying float vFinish; varying float vLamp;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = floor( color.a * 10.0 + 0.001 ); vLamp = color.a * 100.0 - vFinish * 10.0;');
  shader.fragmentShader = `varying float vFinish; varying float vLamp; uniform float uLamps;\n${shader.fragmentShader}`
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat steel = step( abs( vFinish - 1.0 ), 0.5 ), wet = step( 1.5, vFinish ); roughnessFactor = mix( mix( roughnessFactor, 0.34, steel ), 0.2, wet );')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = steel * 0.8;')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * ( vLamp > 8.0 ? mix( 0.5, 2.6, uLamps ) : vLamp * uLamps * 0.5 ) * vec3( 1.0, 0.93, 0.80 );');
};
return paint; };
const paint = painted(lamps);
/** A closed shop is dark, so each has its own lamps. */
const glow = Object.fromEntries(SHOPS.map((s) => [s.id, { value: 0 }])) as Record<ShopId, { value: number }>, PAINT = Object.fromEntries(SHOPS.map((s) => [s.id, painted(glow[s.id])])) as unknown as Record<ShopId, THREE.Material>;
/** Where the board hangs that says when a closed shop opens: height and out. */
const BOARD: Record<ShopId, readonly [number, number]> = { dahi: [1.75, 0.04], momos: [1.62, -0.2], books: [1.45, -0.02], gayatri: [1.45, -0.02] };
/** Clothes and skin of someone who stands in a shop's light. */
const worn = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
worn.onBeforeCompile = (shader) => {
  shader.uniforms.uLamps = lamps;
  shader.fragmentShader = `uniform float uLamps;\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * uLamps * 0.34 * vec3( 1.0, 0.93, 0.80 );');
};

/** One shop: the full model up close, a simple one from afar. */
function Building({ shop }: { shop: Shop }) {
  const nodes = useNodes(), near = useRef<THREE.Mesh>(null), far = useRef<THREE.Mesh>(null), full = FULL[useStore((s) => s.quality)], open = useOpen(shop.id), shutter = nodes[`shutter_${shop.id}`], [y, out] = BOARD[shop.id];
  useFrame(({ camera }, dt) => {
    glow[shop.id].value += (lamps.value * Number(open) - glow[shop.id].value) * (1 - Math.exp(-3 * Math.min(dt, 0.1)));
    near.current!.visible = Math.hypot(camera.position.x - shop.x, camera.position.z - shop.z) < full;
    far.current!.visible = !near.current!.visible;
  });
  return (
    <group position={[shop.x, 0, shop.z]} rotation-y={shop.yaw} name={`shop-${shop.id}`}>
      <mesh ref={near} geometry={nodes[shop.id]!.geometry} material={PAINT[shop.id]} castShadow receiveShadow />
      <mesh ref={far} geometry={nodes[`${shop.id}_far`]!.geometry} material={PAINT[shop.id]} castShadow receiveShadow />
      {!open && shutter && <mesh geometry={shutter.geometry} material={PAINT[shop.id]} castShadow receiveShadow />}
      {!open && <><Sign text="CLOSED" bg="#8c1f1a" x={0} y={y} z={out} yaw={0} width={1.7} height={0.36} /><Sign text={`Opens at ${hourText(HOURS[shop.id][0])}`} bg="#16243b" x={0} y={y - 0.36} z={out} yaw={0} width={1.7} height={0.3} /></>}
      {shop.id === 'gayatri' && <mesh geometry={nodes.glass!.geometry} renderOrder={2}><meshStandardMaterial color="#d9f0ee" roughness={0.04} transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} /></mesh>}
    </group>
  );
}

const hand = new THREE.Vector3(), rest = new THREE.Vector3();
/** A keeper at work, with what they hold. */
function KeeperAt({ shop, burst }: { shop: Shop; burst: { value: number } }) {
  const kit = useKeepers(), nodes = useNodes(), open = useOpen(shop.id), who = KEEPERS[shop.id], seed = SHOPS.indexOf(shop), low = useStore((s) => s.quality === 'low');
  const { rig, near, far } = useMemo(() => {
    const r = new Rig(kit), tints = { cloth: who.cloth, jeans: who.jeans, skin: who.skin, ...face(who.skin), ...(who.brow && { brow: who.brow }), ...(who.second && { pattern: who.second }) };
    const wear = (tail: string) => r.mesh(assemble(kit, ['guard', ...who.pieces].filter((p) => !tail || p !== 'glasses').map((p) => p + tail), tints), worn);
    return { rig: r, near: wear(''), far: wear('_far') };
  }, [kit, who]);
  useEffect(() => () => { near.geometry.dispose(); far.geometry.dispose(); rig.skeleton.dispose(); }, [rig, near, far]);
  const body = useMemo<Body>(() => ({ ...fromShop(shop, who.u, who.out), y: 0, yaw: shop.yaw, anim: 0, emote: 0, emoteUntil: 0, kickAt: -Infinity, levelAt: -Infinity, riding: false, lantern: false }), [shop, who]);
  const motion = useMemo(() => still(body), [body]), prop = useRef<THREE.Group>(null), gaze = useRef(0);
  useFrame(({ camera }, dtRaw) => {
    const away = Math.hypot(camera.position.x - body.x, camera.position.z - body.z), seen = open && away < PEOPLE;
    rig.root.visible = prop.current!.visible = seen;
    if (!seen) return;
    const dt = Math.min(dtRaw, 0.1), now = performance.now(), { pose, k } = WORK[shop.id](now / 1000 + seed * 2.3), p = { ...step(motion, body, 80 + seed * 3, dt, now), ...pose };
    // Looks up at whoever stands in front.
    const off = angleDelta(shop.yaw, Math.atan2(me.x - body.x, me.z - body.z)), look = Math.hypot(me.x - body.x, me.z - body.z) < 5 && Math.abs(off) < 1.3 && Math.sin(now / 2600 + seed) > -0.2;
    gaze.current += (Number(look) - gaze.current) * (1 - Math.exp(-5 * dt));
    p.look += (off * 0.9 - p.look) * gaze.current;
    p.nod += (0.06 - p.nod) * gaze.current * 0.85;
    rig.root.position.set(body.x, shop.id === 'dahi' ? 0.05 : shop.id === 'momos' ? 0.03 : 0.1, body.z);
    rig.root.rotation.y = shop.yaw;
    rig.root.scale.set(who.size[0], who.size[1], who.size[0]);
    near.visible = !low && camera.position.distanceTo(rig.root.position) < CLOSE;
    far.visible = !near.visible;
    rig.pose(p, false, 0, 0, (now / 1000 + seed * 1.1) % 4.3 < 0.13);
    // The thing they hold, in the shop's own space.
    const t = prop.current!;
    rig.root.updateWorldMatrix(true, true);
    t.parent!.worldToLocal(rig.hand(hand));
    if (shop.id === 'dahi') { t.position.set(0.9, Math.min(1.10, hand.y - 0.04), hand.z + 0.05); t.rotation.x = 0.03 + k * 0.05; }
    else if (shop.id === 'momos') { rest.set(-0.36, 1.418, -0.68); t.position.copy(rest).lerp(hand.setY(hand.y - 0.20), k); t.rotation.z = 0.5 * k; burst.value = k; }
    else if (shop.id === 'books') { t.position.copy(hand).y += 0.02; t.rotation.set(-1.15 + 0.4 * k, 0, 0); }
    else t.position.set(-0.24, 0.986, -0.50);
  });
  const model = shop.id === 'dahi' ? 'saw' : shop.id === 'momos' ? 'lid' : shop.id === 'gayatri' ? 'bag' : null;
  return (
    <>
      <primitive object={rig.root} />
      <group position={[shop.x, 0, shop.z]} rotation-y={shop.yaw}>
        <group ref={prop}>{model ? <mesh geometry={nodes[model]!.geometry} material={paint} /> : <mesh position={[0.02, 0.1, 0.05]}><planeGeometry args={[0.21, 0.297]} /><meshStandardMaterial color="#f7f4ea" side={THREE.DoubleSide} /></mesh>}</group>
      </group>
    </>
  );
}

function Ice() {
  const nodes = useNodes(), low = useStore((s) => s.quality !== 'high'), material = useMemo(() => iceMaterial(low), [low]), all = useMemo(iceInShop, []), mesh = useRef<THREE.InstancedMesh>(null);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => { all.forEach((m, i) => mesh.current!.setMatrixAt(i, m)); mesh.current!.computeBoundingSphere(); }, [all, material]); // a new material makes a new mesh
  return <instancedMesh ref={mesh} args={[nodes.ice!.geometry, material, all.length]} castShadow receiveShadow renderOrder={1} />;
}

function Row() {
  const quality = useStore((s) => s.quality), evening = useStore((s) => s.evening), group = useRef<THREE.Group>(null), extras = useRef<THREE.Group>(null);
  const nodes = useNodes(), hot = useOpen('momos'), cold = useOpen('dahi');
  const boards = useMemo(makeBoards, []), air = useMemo(() => vapour(quality === 'low', (id) => (id === 'momos' ? hot : cold)), [quality, hot, cold]), signs = useRef<THREE.MeshStandardMaterial>(null);
  useEffect(() => () => { boards.map.dispose(); boards.geometry.dispose(); }, [boards]);
  useEffect(() => () => { air.geometry.dispose(); air.material.dispose(); }, [air]);
  useFrame(({ camera }, dt) => {
    time.value += Math.min(dt, 0.1);
    lamps.value += (Number(evening) - lamps.value) * (1 - Math.exp(-3 * Math.min(dt, 0.1)));
    signs.current!.emissiveIntensity = 0.06 + lamps.value * 0.85;
    extras.current!.visible = Math.hypot(camera.position.x - SHOPS[1].x, camera.position.z - SHOPS[1].z) < 60;
  }, -0.4);
  return (
    <group ref={group} name="shops">
      {SHOPS.map((s) => <Building key={s.id} shop={s} />)}
      <mesh geometry={boards.geometry} receiveShadow><meshStandardMaterial ref={signs} map={boards.map} emissiveMap={boards.map} emissive="#ffffff" roughness={0.6} alphaTest={0.4} /></mesh>
      <group ref={extras}>
        <Ice />
        <mesh geometry={air.geometry} material={air.material} frustumCulled={false} renderOrder={3} />
        <Goods ice={nodes.ice!.geometry} />
        {SHOPS.map((s) => <KeeperAt key={s.id} shop={s} burst={air.burst} />)}
      </group>
    </group>
  );
}

/** DAHI, MAMAN MOMOS, BOOK ISLAND and GAYATRI, placed by packages/shared/src/shops.ts. */
export const Shops = () => <Loaded plain={null}><Row /></Loaded>;
