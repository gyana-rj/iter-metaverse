import { MELT_MS, MOST_BLOCKS, SHOPS, type Shop, type ShopId, customersAt, fromShop, inWoods, itemOf, meltSize } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { steam } from '../camp/fire.ts';
import { campusNow } from '../clock.ts';
import { lookOf, pastime, useFigure } from '../fees/People.tsx';
import { type Body, bodyOf, me, remotes } from '../net.ts';
import { useGuards } from '../players/model.ts';
import { get, useStore } from '../store.ts';
import { canvasTexture } from '../world/labels.ts';
import { goodsGeometry, goodsMaterial, isFlat, isHot } from './goods.ts';
import { iceMaterial } from './ice.ts';
import { printed, slabs, slide } from './state.ts';

const PLATES = 16, FAR = 60;
const o = new THREE.Object3D(), size = new THREE.Vector3();

/** One person's purchase, in their hand. */
function InHand({ id }: { id: number }) {
  const goods = useStore((s) => s.players.find((p) => p.id === id)?.goods), mine = useStore((s) => s.myId === id), ref = useRef<THREE.Group>(null);
  const item = goods?.item, left = goods?.left ?? 0;
  // Only I have my own picture; the others see a print of a camp.
  const photo = useMemo(() => { const url = mine && item === 'print-photo' ? printed() : null; if (!url) return null; const t = new THREE.TextureLoader().load(url); t.colorSpace = THREE.SRGBColorSpace; return t; }, [mine, item]);
  useEffect(() => () => photo?.dispose(), [photo]);
  useFrame(({ camera }) => {
    const g = ref.current, b = bodyOf(id);
    if (!g) return;
    g.visible = !!b?.hand && b.y > -50 && !b.riding && !inWoods(b.x) && Math.hypot(b.x - camera.position.x, b.z - camera.position.z) < FAR && Math.hypot(b.hand.x - b.x, b.hand.z - b.z) < 1.5;
    if (!g.visible || !item) return;
    const s = Math.sin(b!.yaw), c = Math.cos(b!.yaw), flat = isFlat(item), ahead = flat ? (item === 'cubes' ? 0.05 : 0.11) : 0.06;
    g.position.copy(b!.hand!).add(size.set(s * ahead, flat ? (item === 'cubes' ? -0.03 : 0.03) : item === 'pen' ? 0.05 : 0.11, c * ahead));
    g.rotation.set(flat ? 0 : -0.25, b!.yaw, item === 'pen' ? 0.3 : 0, 'YXZ');
  });
  const geometry = item && goodsGeometry(item, left);
  if (!geometry) return null;
  return <group ref={ref}><mesh geometry={geometry} material={goodsMaterial} castShadow />{photo && [0, Math.PI].map((yaw) => <mesh key={yaw} rotation-y={yaw} position-z={yaw ? -0.004 : 0.004}><planeGeometry args={[0.256, 0.156]} /><meshStandardMaterial map={photo} roughness={0.4} /></mesh>)}</group>;
}

/** Where a shop makes things, as u, height and out: from the machine to where the thing is picked up. */
const MAKING: Record<ShopId, readonly [from: readonly [number, number, number], to: readonly [number, number, number]]> = {
  momos: [[0.6, 0.945, -0.45], [0.6, 0.945, -0.45]],
  dahi: [[-0.93, 0.47, 0.12], [-0.93, 0.47, 0.12]],
  books: [[0.98, 0.992, -0.5], [0.4, 0.992, -0.46]],
  gayatri: [[1.32, 0.9, -0.56], [1.32, 0.9, -0.2]],
};
/** The order being made: a plate that fills, a cup that fills, or paper that comes out of the machine. */
function Making({ shop }: { shop: Shop }) {
  const at = useStore((s) => s.counters[shop.id]), item = at?.line[0]?.[1], ref = useRef<THREE.Mesh>(null), book = useRef<THREE.Mesh>(null);
  const [from, to] = MAKING[shop.id];
  useFrame(() => {
    const m = ref.current!, b = book.current!, kind = item && itemOf(item).kind;
    m.visible = b.visible = false;
    if (!item || !at || (shop.id === 'gayatri' && kind !== 'poster')) return;
    const k = Math.max(0, Math.min(1, 1 - (at.ready - performance.now()) / itemOf(item).ms)), food = kind === 'food', full = itemOf(item).left ?? 0;
    const geometry = goodsGeometry(item === 'notes' ? 'print-fee' : item, food ? Math.min(full, Math.floor(k * (full + 0.7))) : 0);
    if (!geometry) return;
    const notes = item === 'notes', out = Math.min(1, food ? 1 : notes ? ((k * 6) % 1) * 1.4 : Math.max(0, k - 0.15) / 0.7);
    m.geometry = geometry;
    m.visible = !notes || k < 0.66;
    m.position.set(from[0] + (to[0] - from[0]) * out, from[1], from[2] + (to[2] - from[2]) * out);
    m.rotation.set(food ? 0 : -Math.PI / 2, 0, food || shop.id === 'gayatri' ? 0 : Math.PI / 2);
    // The pages gather in the binder, which gives them their spiral.
    b.visible = notes;
    b.scale.z = 0.15 + 0.85 * Math.min(1, k / 0.66);
    b.position.y = 1.085 + (k > 0.66 ? 0.012 * Math.abs(Math.sin(k * 40)) : 0);
  });
  return (
    <group position={[shop.x, 0, shop.z]} rotation-y={shop.yaw}>
      <mesh ref={ref} material={goodsMaterial} visible={false} />
      <mesh ref={book} geometry={goodsGeometry('notes')!} material={goodsMaterial} visible={false} position={[-0.4, 1.085, -0.4]} rotation-x={-Math.PI / 2} />
    </group>
  );
}

/** Every block on campus: carried in both arms, or sliding on its own puddle. */
function Slabs({ geometry }: { geometry: THREE.BufferGeometry }) {
  const high = useStore((s) => s.quality === 'high'), material = useMemo(() => iceMaterial(!high), [high]), ice = useRef<THREE.InstancedMesh>(null), wet = useRef<THREE.InstancedMesh>(null);
  const spot = useMemo(() => canvasTexture(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 8, 32, 32, 31); g.addColorStop(0, 'rgba(30,38,44,0.55)'); g.addColorStop(0.75, 'rgba(30,38,44,0.4)'); g.addColorStop(1, 'rgba(30,38,44,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }), []);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => spot.dispose(), [spot]);
  useFrame((_, dt) => {
    let n = 0, w = 0;
    slide(Math.min(dt, 0.1));
    for (const s of slabs.values()) {
      if (n >= MOST_BLOCKS) break;
      const left = s.until - performance.now(), k = meltSize(left), b = s.by ? bodyOf(s.by) : undefined;
      if (left <= 0) continue;
      size.set(1.1, 0.44, 0.52).multiplyScalar(k);
      if (b) o.position.set(b.x + Math.sin(b.yaw) * (0.24 + size.z / 2), b.y + 1.02, b.z + Math.cos(b.yaw) * (0.24 + size.z / 2));
      else o.position.set(s.x, size.y / 2 + 0.012, s.z);
      o.rotation.set(0, b ? b.yaw : s.yaw, 0);
      o.scale.copy(size);
      o.updateMatrix();
      ice.current!.setMatrixAt(n++, o.matrix);
      if (b) continue;
      const wide = 1.2 + 1.1 * (1 - left / MELT_MS);
      o.position.y = 0.03;
      o.rotation.set(-Math.PI / 2, 0, s.yaw);
      o.scale.set(wide * 1.25, wide, 1);
      o.updateMatrix();
      wet.current!.setMatrixAt(w++, o.matrix);
    }
    for (const [m, count] of [[ice.current!, n], [wet.current!, w]] as const) { m.count = count; m.visible = count > 0; m.instanceMatrix.needsUpdate = true; }
  });
  return (
    <>
      <instancedMesh ref={wet} args={[undefined, undefined, MOST_BLOCKS]} frustumCulled={false} visible={false}><planeGeometry /><meshStandardMaterial map={spot} transparent depthWrite={false} roughness={0.08} polygonOffset polygonOffsetFactor={-2} /></instancedMesh>
      <instancedMesh key={material.uuid} ref={ice} args={[geometry, material, MOST_BLOCKS]} castShadow frustumCulled={false} visible={false} renderOrder={1} />
    </>
  );
}

/** Steam over every hot plate, in one draw. */
function PlateSteam() {
  const mist = useMemo(() => steam(PLATES), []);
  useEffect(() => () => { mist.g.dispose(); mist.m.dispose(); }, [mist]);
  useFrame(() => {
    let n = 0;
    for (const b of [me, ...remotes.values()]) {
      if (n >= PLATES || !isHot(b.goods?.item) || !b.hand || b.riding || b.y < -50 || inWoods(b.x)) continue;
      for (let k = 0; k < 3; k++) mist.cups.setXYZW(n * 3 + k, b.hand.x + Math.sin(b.yaw) * 0.11 + (k - 1) * 0.05, b.hand.y + 0.06, b.hand.z + Math.cos(b.yaw) * 0.11, n * 0.37 + k * 0.21);
      n++;
    }
    mist.g.instanceCount = n * 3;
    mist.cups.needsUpdate = true;
  });
  return <mesh geometry={mist.g} material={mist.m} frustumCulled={false} renderOrder={9} />;
}

/** The side of the counter where the campus students wait; players walk straight up the middle. */
const SIDE: Record<ShopId, number> = { momos: -0.85, dahi: 0.95, books: -0.85, gayatri: -0.95 };
const PACE = 1.6, visible = { current: true };
function Customer({ shop, n, place, onGone }: { shop: Shop; n: number; place: number | null; onGone: () => void }) {
  const kit = useGuards(), door = useMemo(() => fromShop(shop, SIDE[shop.id] * 3.2, 7), [shop]), gone = useRef(false);
  const spot = (p: number) => fromShop(shop, SIDE[shop.id] + (p % 2) * 0.12, 0.85 + p * 0.85);
  const body = useMemo<Body>(() => ({ ...door, y: 0, yaw: shop.yaw + Math.PI, anim: 0, emote: 0, emoteUntil: 0, kickAt: -Infinity, levelAt: -Infinity, riding: false, lantern: false }), []);
  const rig = useFigure(kit, lookOf(kit, n), body, n % 97, [0.97 + (n % 3) * 0.03, 0.95 + (n % 4) * 0.03], visible, (p, now) => (body.anim || !place ? p : pastime(p, n, now).pose));
  useFrame((_, dt) => {
    const to = place === null ? door : spot(place), dx = to.x - body.x, dz = to.z - body.z, d = Math.hypot(dx, dz), go = Math.min(d, PACE * Math.min(dt, 0.1));
    if (d < 0.05) { body.anim = 0; body.yaw = shop.yaw + Math.PI; if (place === null && !gone.current) { gone.current = true; onGone(); } return; }
    Object.assign(body, { x: body.x + (dx / d) * go, z: body.z + (dz / d) * go, yaw: Math.atan2(dx, dz), anim: 1 });
  }, -1);
  return <primitive object={rig.root} />;
}
/** A shop's short line of students who are not players. Everybody sees the same ones. */
function Customers({ shop }: { shop: Shop }) {
  const few = useStore((s) => s.quality === 'low'), [list, setList] = useState<{ n: number; place: number | null }[]>([]);
  useEffect(() => {
    const look = () => {
      const now = campusNow(), near = Math.hypot(me.x - shop.x, me.z - shop.z) < 45 && !get().woods, line = now !== undefined && near ? customersAt(shop.id, now).slice(0, few ? 1 : 3) : [];
      setList((was) => {
        const next = near ? [...line, ...was.filter((w) => !line.some((l) => l.n === w.n)).map((w) => ({ n: w.n, place: null }))] : [];
        return JSON.stringify(next) === JSON.stringify(was) ? was : next;
      });
    };
    look();
    const t = setInterval(look, 700);
    return () => clearInterval(t);
  }, [shop, few]);
  return list.map(({ n, place }) => <Customer key={n} shop={shop} n={n} place={place} onGone={() => setList((l) => l.filter((c) => c.n !== n))} />);
}

/** Everything that comes out of the shops, and who waits for it. */
export function Goods({ ice }: { ice: THREE.BufferGeometry }) {
  const holders = useStore((s) => s.players.filter((p) => p.goods).map((p) => p.id).join());
  return (
    <>
      {holders && holders.split(',').map((id) => <InHand key={id} id={Number(id)} />)}
      {SHOPS.map((s) => <Making key={s.id} shop={s} />)}
      {SHOPS.map((s) => <Customers key={s.id} shop={s} />)}
      <Slabs geometry={ice} />
      <PlateSteam />
    </>
  );
}
