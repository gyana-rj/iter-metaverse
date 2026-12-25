import { ANIM, HAIR_STYLES, HALL, HOODIE_COLORS, LANES, SKIN_TONES, type FeeLines, fromHall, inFeeHall, placeAt, toHall } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { gesture } from '../gate/guards.ts';
import { type Body, angleDelta, bubble, me, remotes } from '../net.ts';
import { Bubble } from '../players/Avatar.tsx';
import { type Kit, assemble, dress, face, useGuards } from '../players/model.ts';
import { type Pose, still, step } from '../players/pose.ts';
import { Rig, cloth } from '../players/rig.ts';
import { useStore } from '../store.ts';
import { canvasTexture } from '../world/labels.ts';
import { CLERK_ID, myPlace } from './state.ts';
import { DOORSTEP, EXIT, JOKES, type Spot, mustShow, route } from './walk.ts';

const PACE = 1.9, TALK_EVERY = 7_000, NEAR = 7;
const INWARD = HALL.yaw + Math.PI;
/** Direction of a step in the hall, as a heading in the world. */
const heading = (du: number, dv: number) => HALL.yaw + Math.atan2(du, -dv);
const stand = (at: Spot, yaw: number): Body => ({ ...fromHall(at.u, at.v), y: 0, yaw, anim: ANIM.idle, emote: 0, emoteUntil: 0, kickAt: -Infinity, levelAt: -Infinity, riding: false, lantern: false });

type Look = readonly [near: THREE.BufferGeometry, far: THREE.BufferGeometry];
/** Ten different students, each dressed once and shared by everyone who looks like that. */
const wardrobe = new Map<number, Look>();
const PATTERNS = [undefined, 'stripes', undefined, 'checks', undefined] as const, CAPS = ['cap-red', 'cap-gold'] as const;
export function lookOf(kit: Kit, id: number): Look {
  const n = Math.abs(id) % 10, pattern = PATTERNS[n % 5], cap = n % 5 === 2 ? CAPS[n % 2] : undefined;
  const outfit = { id: n, color: HOODIE_COLORS[(n * 3 + 1) % HOODIE_COLORS.length]!, hair: HAIR_STYLES[(n * 2 + (n >> 1)) % HAIR_STYLES.length]!, skin: SKIN_TONES[(n * 3) % SKIN_TONES.length]!, look: { ...(pattern && { pattern }), ...(cap && { cap }) } };
  if (!wardrobe.has(n)) wardrobe.set(n, [dress(kit, outfit, false), dress(kit, outfit, true)]);
  return wardrobe.get(n)!;
}

/** A body on the student's skeleton whose pose is decided every frame. */
export function useFigure(kit: Kit, [near, far]: Look, body: Body, seed: number, size: readonly [number, number], shown: RefObject<boolean>, pose: (p: Pose, now: number, dt: number) => Pose) {
  const rig = useMemo(() => new Rig(kit), [kit]), mesh = useMemo(() => ({ near: rig.mesh(near, cloth), far: rig.mesh(far, cloth) }), [rig, near, far]);
  useEffect(() => () => { rig.root.remove(mesh.near, mesh.far); }, [rig, mesh]);
  useEffect(() => () => rig.skeleton.dispose(), [rig]);
  const motion = useMemo(() => still(body), [body]), low = useStore((s) => s.quality === 'low');
  useFrame(({ camera }, dtRaw) => {
    rig.root.visible = shown.current && Math.hypot(camera.position.x - body.x, camera.position.z - body.z) > 1; // never a cap across the whole picture
    if (!shown.current) return;
    const dt = Math.min(dtRaw, 0.1), now = performance.now(), root = rig.root, p = pose(step(motion, body, seed, dt, now), now, dt);
    root.position.set(body.x, 0, body.z);
    root.rotation.y += angleDelta(root.rotation.y, body.yaw) * (1 - Math.exp(-7 * dt));
    root.scale.set(size[0], size[1], size[0]);
    mesh.near.visible = !low && camera.position.distanceTo(root.position) < NEAR;
    mesh.far.visible = !mesh.near.visible;
    rig.pose(p, false, 0, 0, (now / 1000 + seed * 1.1) % 4.1 < 0.13);
  });
  return rig;
}

/** Where phones are being looked at, by who holds them. */
export const phones = new Map<number, { at: THREE.Vector3; yaw: number }>();
/** Everybody who stands on the hall's floor, for the soft shadows under them. */
export const standing = new Map<number, Body>();

/** What a waiting student does with their time. */
export function pastime(p: Pose, id: number, now: number): { pose: Pose; phone: boolean } {
  const t = now / 1000 + Math.abs(id) * 3.7, turn = Math.floor(t / 9), what = (Math.abs(id) + turn) % 4, k = Math.min(1, (t % 9) / 0.5, (9 - (t % 9)) / 0.5);
  if (what === 0) return { pose: { ...p, armRx: p.armRx - 0.72 * k, armRz: p.armRz + 0.1 * k, armRy: 0.3 * k, elbowR: p.elbowR + 1.25 * k, nod: p.nod + 0.38 * k }, phone: k > 0.6 };
  if (what === 1) { const s = Math.sin(t * 3.1) * Math.sin(t * 1.3); return { pose: { ...p, look: p.look + 0.75 * k, twist: p.twist + 0.4 * k, armRx: p.armRx - (0.55 + 0.2 * s) * k, elbowR: p.elbowR + (0.95 + 0.3 * s) * k }, phone: false }; }
  if (what === 2) return { pose: { ...p, armLx: p.armLx - 0.45 * k, armRx: p.armRx - 0.45 * k, armLy: -0.9 * k, armRy: 0.9 * k, elbowL: p.elbowL + 1.35 * k, elbowR: p.elbowR + 1.35 * k, cock: 0.08 * k }, phone: false };
  return { pose: p, phone: false };
}

interface RegularProps { id: number; place: { lane: number; n: number } | null; fresh: boolean; shown: RefObject<boolean>; onGone: (id: number) => void }
/** One of the students who were in line already: shuffles forward, passes the time, and walks out after paying. */
function Regular({ id, place, fresh, shown, onGone }: RegularProps) {
  const kit = useGuards(), n = Math.abs(id) % 10, first = useRef(fresh && place ? placeAt(place.lane, place.n) : DOORSTEP);
  const body = useMemo(() => stand(first.current, INWARD), []), leg = useRef(0), hand = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => { standing.set(id, body); return () => { standing.delete(id); phones.delete(id); }; }, [id, body]);
  const rig = useFigure(kit, lookOf(kit, id), body, Math.abs(id), [0.97 + (n % 3) * 0.03, 0.95 + (n % 4) * 0.03], shown, (p, now) => {
    if (body.anim !== ANIM.idle || !place) { phones.delete(id); return p; }
    const { pose, phone } = place.n ? pastime(p, id, now) : { pose: p, phone: false };
    if (phone) { rig.hand(hand); phones.set(id, { at: hand, yaw: body.yaw }); } else phones.delete(id);
    return pose;
  });
  useFrame((_, dtRaw) => {
    const at = toHall(body.x, body.z), end = place ? placeAt(place.lane, place.n) : EXIT[leg.current]!;
    if (!shown.current) { if (!place) onGone(id); else Object.assign(body, fromHall(end.u, end.v)); return; }
    const to = place ? route(at, end) : end, du = to.u - at.u, dv = to.v - at.v, d = Math.hypot(du, dv), go = Math.min(d, PACE * Math.min(dtRaw, 0.1));
    if (d < 0.05) {
      body.anim = ANIM.idle;
      body.yaw = INWARD;
      if (!place && ++leg.current >= EXIT.length) { leg.current = EXIT.length - 1; onGone(id); }
      return;
    }
    body.anim = ANIM.walk;
    body.yaw = heading(du, dv);
    Object.assign(body, fromHall(at.u + (du / d) * go, at.v + (dv / d) * go));
  }, -1);
  return <><primitive object={rig.root} /><Bubble id={id} body={body} /></>;
}

const CLERKS = [
  { skin: '#bd8459', brow: '#1f1713', shirt: '#e6dcc3', pieces: ['shirt', 'hair_long_cap', 'glasses'], size: [0.95, 0.97] },
  { skin: '#8a5638', brow: '#8b8781', shirt: '#b9cbd6', pieces: ['shirt_belly', 'hair_grey', 'moustache', 'glasses'], size: [1.06, 0.99] },
  { skin: '#9c6340', brow: '#1a120e', shirt: '#d8c0b4', pieces: ['shirt', 'hair_short_cap', 'moustache'], size: [1, 1.02] },
] as const;
/** Behind the glass: reads the slip, stamps it, looks up at whoever is next. */
function Clerk({ n, shown }: { n: number; shown: RefObject<boolean> }) {
  const kit = useGuards(), who = CLERKS[n]!, front = useStore((s) => s.fees.lines[n]?.[0]), busy = useStore((s) => front !== undefined && s.fees.busy.includes(front));
  const look = useMemo<Look>(() => {
    const wear = (far: boolean) => assemble(kit, ['guard', ...who.pieces].filter((p) => !far || p !== 'glasses').map((p) => (far ? `${p}_far` : p)), { cloth: who.shirt, jeans: '#3b3a3d', cap: '#232d4d', skin: who.skin, ...face(who.skin), brow: who.brow });
    return [wear(false), wear(true)];
  }, [kit, who]);
  useEffect(() => () => look.forEach((g) => g.dispose()), [look]);
  const body = useMemo(() => stand({ u: LANES[n]!, v: HALL.clerk - 0.35 }, HALL.yaw), [n]), since = useRef(0), was = useRef(false), k = useRef(0);
  const rig = useFigure(kit, look, body, 70 + n * 3, who.size, shown, (p, now, dt) => {
    if (busy !== was.current) { was.current = busy; since.current = now; }
    k.current += (Number(busy) - k.current) * (1 - Math.exp(-7 * dt));
    if (k.current < 0.02) return { ...p, nod: p.nod + 0.08 };
    // Reads first, then the stamp comes down twice.
    const s = (now - since.current) / 1000, hit = Math.max(0, ...[2.1, 2.8].map((at) => 1 - Math.abs(s - at) / 0.22)), g = gesture('check', 0), out = { ...p };
    for (const key of Object.keys(g) as (keyof Pose)[]) out[key] += (g[key]! - out[key]) * k.current;
    if (s > 1.6) { out.armRx += (-0.35 + 0.5 * hit) * k.current; out.elbowR -= 0.35 * hit * k.current; }
    return out;
  });
  return <><primitive object={rig.root} /><Bubble id={CLERK_ID - n} body={useMemo(() => ({ ...body, y: 0 }), [body])} /></>;
}

const placeOf = (lines: FeeLines['lines'], id: number) => { for (const [lane, l] of lines.entries()) { const n = l.indexOf(id); if (n >= 0) return { lane, n }; } return null; };

/** The clerks, and the students in line who are not players. */
export function HallPeople({ shown }: { shown: RefObject<boolean> }) {
  const lines = useStore((s) => s.fees.lines), few = useStore((s) => s.touch || s.quality === 'low');
  const drawn = useMemo(() => lines.flatMap((l) => (few ? mustShow(l) : l.filter((id) => id < 0))), [lines, few]);
  const [gone, setGone] = useState<number[]>([]), before = useRef<number[]>([]), begun = useRef(false), fresh = !begun.current;
  useEffect(() => {
    const left = before.current.filter((id) => !drawn.includes(id));
    before.current = drawn;
    if (drawn.length) begun.current = true;
    setGone((g) => [...new Set([...g, ...left])].filter((id) => !drawn.includes(id)));
  }, [drawn]);
  const talkAt = useRef(performance.now() + 2_500), last = useRef(-1);
  useFrame(() => {
    const now = performance.now();
    if (now < talkAt.current || !shown.current || !inFeeHall(me.x, me.z)) return;
    talkAt.current = now + TALK_EVERY + Math.random() * 4_000;
    // Whoever stands closest talks, so waiting is less dull.
    const mine = myPlace(), near = [...standing].filter(([id, b]) => id < 0 && b.anim === ANIM.idle && (!mine || placeOf(lines, id)?.lane === mine.lane)).sort(([, a], [, b]) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)).slice(0, 2);
    const who = near[Math.floor(Math.random() * near.length)];
    if (who) bubble(who[0], JOKES[(last.current = (last.current + 1 + Math.floor(Math.random() * 3)) % JOKES.length)]!);
  });
  const ids = [...drawn, ...gone.filter((id) => !drawn.includes(id))];
  return (
    <>
      {LANES.map((_, n) => <Clerk key={n} n={n} shown={shown} />)}
      {ids.map((id) => <Regular key={id} id={id} place={drawn.includes(id) ? placeOf(lines, id) : null} fresh={fresh} shown={shown} onGone={(g) => setGone((all) => all.filter((o) => o !== g))} />)}
      <Phones shown={shown} />
      <Shades shown={shown} />
    </>
  );
}

const o = new THREE.Object3D();
/** The phones in people's hands, in one draw. */
function Phones({ shown }: { shown: RefObject<boolean> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useFrame(() => {
    let n = 0;
    if (shown.current) for (const { at, yaw } of phones.values()) {
      o.position.copy(at);
      o.position.y += 0.05;
      o.rotation.set(-0.7, yaw, 0, 'YXZ');
      o.updateMatrix();
      mesh.current!.setMatrixAt(n++, o.matrix);
    }
    Object.assign(mesh.current!, { count: n, visible: n > 0 });
    mesh.current!.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, 16]} frustumCulled={false}><boxGeometry args={[0.075, 0.15, 0.012]} /><meshStandardMaterial color="#15181d" roughness={0.3} emissive="#5f86b8" emissiveIntensity={0.35} /></instancedMesh>;
}

/** Soft shadows under everyone's feet: the room has no light that could cast them. */
function Shades({ shown }: { shown: RefObject<boolean> }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const map = useMemo(() => canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 31);
    g.addColorStop(0, 'rgba(30,24,16,0.5)');
    g.addColorStop(1, 'rgba(30,24,16,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  }), []);
  useEffect(() => () => map.dispose(), [map]);
  useFrame(() => {
    let n = 0;
    if (shown.current) for (const b of [me, ...remotes.values(), ...standing.values()]) {
      if (n >= 64 || !inFeeHall(b.x, b.z) || b.y > 1) continue;
      o.position.set(b.x, 0.02, b.z);
      o.rotation.set(-Math.PI / 2, 0, 0);
      o.updateMatrix();
      mesh.current!.setMatrixAt(n++, o.matrix);
    }
    Object.assign(mesh.current!, { count: n, visible: n > 0 });
    mesh.current!.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, undefined, 64]} frustumCulled={false}><planeGeometry args={[0.95, 0.95]} /><meshBasicMaterial map={map} transparent depthWrite={false} /></instancedMesh>;
}
