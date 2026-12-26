import { ANIM, REACTIONS, atCamp, cosmetic, inFeeHall, inWoods, istDay, type Look, type PlayerInfo } from '@iter/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { focus } from '../camp/state.ts';
import { campusNow } from '../clock.ts';
import { talking } from '../camp/sit.ts';
import { get, isDark, useStore } from '../store.ts';
import { prepare } from '../world/prepare.ts';
import { type Body, angleDelta, me } from '../net.ts';
import { box, merge, tint } from '../world/geo.ts';
import { Loaded } from '../world/HeroGate.tsx';
import { makeLabel } from '../world/labels.ts';
import { scooterGeometry } from '../world/scooter.ts';
import { Drape, gilt, glow, wool } from '../guardian/drape.ts';
import { type Kit, type Outfit, dress, dressWarden, scooterModel, useKit, useWarden } from './model.ts';
import { fanning, guarding, holding, staffed, still, step, watchful } from './pose.ts';
import { Rig, cloth, gloss } from './rig.ts';
import { type Box, stack } from './tags.ts';

const SKIN = ['#8d5b3e', '#a9714b', '#c08a5f', '#74482f'], PANTS = ['#2f3e5c', '#3c3c40', '#5a4a3a'];
export const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });

const scooters = new Map<string | undefined, THREE.BufferGeometry>();
/** One geometry per paint, shared by everyone who rides it. */
function scooterFor(color?: string) {
  const g = scooters.get(color) ?? scooterGeometry(color);
  scooters.set(color, g);
  return g;
}
const LEVEL_MS = 1400;

/** Hoodie pattern and headwear, merged into the torso so they cost nothing extra to draw. */
function extras(look: Look) {
  const out: THREE.BufferGeometry[] = [], pattern = cosmetic(look, 'pattern'), cap = cosmetic(look, 'cap');
  if (pattern?.id === 'stripes') for (const y of [0.98, 1.14, 1.3]) out.push(tint(new THREE.CylinderGeometry(0.247, 0.247, 0.05, 16, 1, true).scale(1, 1, 0.8).translate(0, y, 0), pattern.value));
  if (pattern?.id === 'checks') for (let i = 0; i < 9; i++) if (i % 2 === 0) out.push(tint(box(0.1, 0.1, 0.02, -0.1 + (i % 3) * 0.1, 1.12 + Math.floor(i / 3) * 0.1, 0.19), pattern.value));
  if (cap) out.push(tint(new THREE.SphereGeometry(0.23, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).rotateX(-0.12).translate(0, 1.68, -0.01), cap.value), tint(box(0.24, 0.025, 0.2, 0, 1.72, 0.27), cap.value));
  return out;
}

/** Five meshes per avatar (body, two arms, two legs), colours baked in, joints at the origin. */
export function bodyParts(color: string, id: number, look: Look = {}) {
  const skin = SKIN[id % SKIN.length]!, pants = PANTS[id % PANTS.length]!, dark = `#${new THREE.Color(color).multiplyScalar(0.72).getHexString()}`;
  const limb = (r: number, len: number, c: string) => tint(new THREE.CapsuleGeometry(r, len, 3, 8).translate(0, -len / 2 - r * 0.5, 0), c);
  return {
    torso: merge([
      tint(new THREE.CapsuleGeometry(0.24, 0.36, 4, 10).scale(1, 1, 0.78).translate(0, 1.12, 0), color),
      tint(new THREE.TorusGeometry(0.15, 0.07, 6, 12).rotateX(Math.PI / 2).translate(0, 1.42, -0.02), dark),
      tint(box(0.34, 0.16, 0.05, 0, 0.98, 0.18), dark),
      tint(box(0.36, 0.46, 0.18, 0, 1.16, -0.27), '#2a3040'),
      tint(new THREE.SphereGeometry(0.2, 14, 10).translate(0, 1.64, 0), skin),
      tint(new THREE.SphereGeometry(0.215, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5).rotateX(-0.35).translate(0, 1.67, -0.015), '#1c1613'),
      tint(box(0.04, 0.05, 0.02, -0.07, 1.66, 0.19), '#111111'),
      tint(box(0.04, 0.05, 0.02, 0.07, 1.66, 0.19), '#111111'),
      ...extras(look),
    ]),
    arm: merge([limb(0.075, 0.42, color), tint(new THREE.SphereGeometry(0.075, 8, 6).translate(0, -0.56, 0), skin)]),
    leg: merge([limb(0.1, 0.56, pants), tint(box(0.17, 0.11, 0.3, 0, -0.74, 0.05), '#f1efe9')]),
  };
}

const RING = new THREE.RingGeometry(0.55, 0.75, 32);

interface StudentProps { outfit: Outfit; body: Body; children?: ReactNode; /** Wears the Guardian's costume. */ warden?: boolean }

/** The simple figure shown until the model has loaded, or if it cannot: five meshes with their joints at the origin. */
function PlainStudent({ outfit: { color, id, look }, body }: StudentProps) {
  const hips = useRef<THREE.Group>(null), phase = useRef(0), bike = useRef<THREE.Mesh>(null);
  const armL = useRef<THREE.Mesh>(null), armR = useRef<THREE.Mesh>(null), legL = useRef<THREE.Mesh>(null), legR = useRef<THREE.Mesh>(null);
  const parts = useMemo(() => bodyParts(color, Math.abs(id), look), [color, id, look]);
  useEffect(() => () => Object.values(parts).forEach((g) => g.dispose()), [parts]);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), k = 1 - Math.exp(-14 * dt), now = performance.now(), t = now / 1000, h = hips.current!;
    bike.current!.visible = body.riding;
    const moving = body.anim === ANIM.walk || body.anim === ANIM.run, run = body.anim === ANIM.run;
    if (moving) phase.current += dt * (run ? 13 : 8.5);
    const swing = moving ? Math.sin(phase.current) * (run ? 1.05 : 0.6) : 0;
    // Target pose: arm swing (x) and lift (z), legs, bounce, lean, twist.
    let alx = -swing, arx = swing, alz = 0.1, arz = -0.1, llx = swing, lrx = -swing, bounce = moving ? Math.abs(Math.cos(phase.current)) * 0.06 : Math.sin(t * 2 + id) * 0.008, twist = 0;
    if (body.anim === ANIM.jump) [alx, arx, alz, arz, llx, lrx] = [-0.6, -0.6, 0.9, -0.9, 0.5, -0.3];
    else if (body.emote && now < body.emoteUntil) {
      if (body.emote === 1) { arx = 0; arz = -2.6 + Math.sin(t * 11) * 0.35; }
      if (body.emote === 2) { alz = 2.7; arz = -2.7; alx = arx = Math.sin(t * 13) * 0.25; bounce = Math.abs(Math.sin(t * 7)) * 0.32; }
      if (body.emote === 4) { alz = 1.5; arz = -1.5; twist = h.rotation.y + dt * 16 / k; bounce = Math.abs(Math.sin(t * 5)) * 0.5; }
      if (body.emote === 3) {
        const b = t * 7;
        alx = Math.sin(b) * 1.3 - 0.8; arx = -Math.sin(b) * 1.3 - 0.8; alz = 0.5; arz = -0.5;
        llx = Math.sin(b) * 0.45; lrx = -llx; bounce = Math.abs(Math.sin(b)) * 0.12; twist = Math.sin(b / 2) * 0.9;
      }
    }
    if (body.riding) [alx, arx, alz, arz, llx, lrx, bounce, twist] = [-1.2, -1.2, 0, 0, -0.95, -0.95, 0.08, 0];
    const kicked = (now - body.kickAt) / 260;
    if (kicked < 1) { lrx = -1.7 * Math.sin(kicked * Math.PI); alx = -0.7; }
    const ease = (o: THREE.Object3D, x: number, z: number) => {
      o.rotation.x += (x - o.rotation.x) * k;
      o.rotation.z += (z - o.rotation.z) * k;
    };
    ease(armL.current!, alx, alz);
    ease(armR.current!, arx, arz);
    ease(legL.current!, llx, 0);
    ease(legR.current!, lrx, 0);
    h.position.y += (bounce - h.position.y) * k;
    h.position.z += ((body.riding ? -0.3 : 0) - h.position.z) * k;
    h.rotation.y += (twist - h.rotation.y) * k;
    if (body.emote !== 4) h.rotation.y %= Math.PI * 2;
    h.rotation.x += ((run ? 0.16 : moving ? 0.05 : 0) - h.rotation.x) * k;
  });

  return (
    <>
      <group ref={hips}>
        <mesh geometry={parts.torso} material={paint} castShadow />
        <mesh ref={armL} geometry={parts.arm} material={paint} position={[0.3, 1.36, 0]} castShadow />
        <mesh ref={armR} geometry={parts.arm} material={paint} position={[-0.3, 1.36, 0]} castShadow />
        <mesh ref={legL} geometry={parts.leg} material={paint} position={[0.12, 0.8, 0]} castShadow />
        <mesh ref={legR} geometry={parts.leg} material={paint} position={[-0.12, 0.8, 0]} castShadow />
      </group>
      <mesh ref={bike} geometry={scooterFor(cosmetic(look, 'scooter')?.value)} material={paint} visible={false} castShadow />
    </>
  );
}

const FAR = 25, /** The Guardian on Low graphics. */ NEAR_LOW = 10, WHEEL = 0.225;
const spot = new THREE.Vector3();

const ModelStudent = (p: StudentProps) => <Figure {...p} kit={useKit()} />;
/** In the Guardian's costume, which is only fetched when somebody wears it. */
const ModelWarden = (p: StudentProps) => <Figure {...p} kit={useWarden()} warden />;
const DIM = 0.22, NIGHT = 0.8;

/** The Blender student: one mesh nearby, a simpler one far away, and a scooter while riding. */
function Figure({ outfit, body, kit, warden = false }: StudentProps & { kit: Kit; warden?: boolean }) {
  const hood = useStore((s) => s.woods) && warden, { color, hair, skin, id, look } = outfit, paint = cosmetic(look, 'scooter')?.value;
  const [near, far, gold, goldFar] = useMemo(() => {
    const outfit = { color, hair, skin, id, look };
    if (!warden) return [dress(kit, outfit, false), dress(kit, outfit, true)] as const;
    const [n, f] = [false, true].map((x) => dressWarden(kit, outfit, x, hood)) as [ReturnType<typeof dressWarden>, ReturnType<typeof dressWarden>];
    return [n.cloth, f.cloth, n.gold, f.gold] as const;
  }, [kit, color, hair, skin, id, look, warden, hood]);
  useEffect(() => () => { for (const g of [near, far, gold, goldFar]) g?.dispose(); }, [near, far, gold, goldFar]);
  const rig = useMemo(() => new Rig(kit), [kit]);
  const mesh = useMemo(() => ({ near: rig.mesh(near, warden ? wool : cloth), far: rig.mesh(far, warden ? wool : cloth), bike: rig.mesh(scooterModel(kit, paint), gloss), gold: gold && rig.mesh(gold, gilt) }), [rig]);
  const drape = useMemo(() => (warden ? new Drape() : null), [rig]), fell = useRef({ y: body.y, rise: 0 });
  mesh.near.geometry = near;
  mesh.far.geometry = far;
  mesh.bike.geometry = scooterModel(kit, paint);
  useEffect(() => () => rig.skeleton.dispose(), [rig]);
  const motion = useMemo(() => still(body), [body]), wheels = useRef({ roll: 0, steer: 0, yaw: body.yaw });
  const three = useThree((s) => s.get), ready = useRef(!warden);
  // Built ahead and shown when done, or everyone's picture would halt the moment a Guardian comes into view.
  useEffect(() => {
    if (ready.current) return;
    const { gl, camera, scene } = three(), show = () => { ready.current = true; };
    prepare(gl, rig.root, camera, scene).then(show, show);
  }, [rig, three]);
  useFrame(({ camera }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), now = performance.now(), w = wheels.current, x = motion.x, z = motion.z;
    let pose = step(motion, body, id, dt, now);
    const down = now < (body.pinnedUntil ?? 0);
    // The arm with the lantern bends and swings less.
    const held = inWoods(body.x), staff = warden && held && !body.held && body.seat === undefined, card = !!body.card && body.card.to > now;
    if (body.held === 'log' || (body.goods?.item === 'block' && !held)) pose = { ...pose, armLx: -0.62, armRx: -0.62, armLz: 0.12, armRz: -0.12, elbowL: 1.15, elbowR: 1.15 };
    else if (body.held === 'brand') pose = { ...pose, armRx: -1.25 + pose.armRx * 0.12, armRz: -0.2, elbowR: 0.95 };
    else if (card && body.anim !== ANIM.jump) pose = { ...pose, armRx: -1.05, armRz: -0.12, elbowR: 0.75 };
    else if (warden && body.anim === ANIM.idle && !body.riding && !body.goods && !body.emote && !down && body.seat === undefined && !body.held) pose = staff ? staffed(watchful(pose, now)) : watchful(pose, now);
    else if (staff) pose = staffed(pose);
    else if (held && body.seat === undefined && !body.held && !down) pose = { ...pose, armRx: pose.armRx * 0.3 - 0.35, armRz: -0.24, elbowR: 0.8 };
    else if (body.goods && !held && !body.riding && body.anim !== ANIM.jump) pose = holding(pose, body, now);
    if (body.bite?.item === 'spicy' && now - body.bite.at < 3200 && !held && !body.riding && body.goods?.item !== 'block') pose = fanning(pose, body, now);
    pose = guarding(pose, body, now);
    // At the camp heads turn to whoever speaks, or to the camera. Shoulders help when it is far round.
    const here = held && atCamp(body) && body.anim === ANIM.idle, to = here ? focus(id) : undefined;
    if (here) pose = talking(pose, body, id, now);
    const want = to && to !== body ? Math.max(-1.75, Math.min(1.75, angleDelta(body.yaw, Math.atan2(to.x - body.x, to.z - body.z)))) : 0;
    body.gaze = (body.gaze ?? 0) + (want - (body.gaze ?? 0)) * (1 - Math.exp(-4 * dt));
    if (Math.abs(body.gaze) > 0.01) {
      const k = Math.min(1, Math.abs(body.gaze) / 0.3);
      pose = { ...pose, look: pose.look * (1 - k) + body.gaze * 0.62, twist: pose.twist + body.gaze * 0.36, nod: pose.nod - (to?.y ? 0.16 * k : 0) };
    }
    const moved = (body.x - x) * Math.sin(body.yaw) + (body.z - z) * Math.cos(body.yaw);
    if (Math.abs(moved) < 3) w.roll = (w.roll + moved / WHEEL) % (Math.PI * 2);
    const turn = dt > 0 ? Math.max(-0.45, Math.min(0.45, (angleDelta(w.yaw, body.yaw) / dt) * 0.25)) : 0;
    w.steer += (turn - w.steer) * (1 - Math.exp(-8 * dt));
    w.yaw = body.yaw;
    const away = rig.root.getWorldPosition(spot).distanceTo(camera.position), reach = warden && get().quality === 'low' ? NEAR_LOW : FAR, simple = away > (mesh.far.visible ? reach - 1 : reach);
    // In the fee hall the camera may be pressed against someone, me included: better no body than the inside of a head.
    const inside = inFeeHall(body.x, body.z) && Math.hypot(camera.position.x - spot.x, camera.position.z - spot.z) < 0.75;
    rig.root.visible = ready.current;
    mesh.far.visible = simple;
    mesh.near.visible = !simple && !inside;
    mesh.bike.visible = body.riding && !simple;
    rig.pose(pose, body.riding, w.steer, w.roll, (now / 1000 + id * 1.3) % (3.4 + (Math.abs(id) % 4) * 0.5) < 0.13);
    if (drape) {
      const f = fell.current;
      if (dt > 0) f.rise += (Math.max(-9, Math.min(9, (body.y - f.y) / dt)) - f.rise) * (1 - Math.exp(-14 * dt));
      f.y = body.y;
      drape.step(rig, dt, { speed: dt > 0 && Math.abs(moved) < 3 ? Math.abs(moved) / dt : 0, rise: held ? 0 : f.rise, turning: dt > 0 ? turn / 0.25 : 0, riding: body.riding, inHand: staff });
      Object.assign(mesh.gold!, { geometry: simple ? goldFar : gold, visible: !inside });
      body.staff = staff ? drape.lamp(rig, body.staff ?? new THREE.Vector3()) : undefined;
      const struck = Math.max(0, 1 - (now - (body.strikeAt ?? -Infinity)) / 1500);
      glow.value += ((isDark(get()) ? NIGHT : DIM) * (staff && !body.lantern ? 0.45 : 1) + 1.2 * struck - glow.value) * (1 - Math.exp(-8 * dt));
    }
    if (held || card || body.goods) rig.hand((body.hand ??= new THREE.Vector3()));
  });
  return <primitive object={rig.root} />;
}

/** A student where `body` says, facing and leaning the right way. Used by players, bots and the join screen. */
export function Student({ outfit, body, children, warden }: StudentProps) {
  const root = useRef<THREE.Group>(null), student = <Loaded plain={<PlainStudent outfit={outfit} body={body} />}><ModelStudent outfit={outfit} body={body} /></Loaded>;
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), r = root.current!;
    r.position.set(body.x, body.y, body.z);
    const turned = angleDelta(r.rotation.y, body.yaw) * (1 - Math.exp(-14 * dt));
    r.rotation.y += turned;
    // Lean into bends while riding.
    const lean = body.riding && dt > 0 ? Math.max(-0.35, Math.min(0.35, (-turned / dt) * 0.2)) : 0;
    r.rotation.z += (lean - r.rotation.z) * (1 - Math.exp(-7 * dt));
  });
  return (
    <group ref={root}>
      {warden ? <Loaded plain={student}><ModelWarden outfit={outfit} body={body} /></Loaded> : student}
      {children}
    </group>
  );
}

export interface AvatarProps { info: PlayerInfo; body: Body }

export function Avatar({ info: { id, color, hair, skin, name, badge, hostel, level, look, survivor, guardian }, body }: AvatarProps) {
  const speaks = useStore((s) => s.voice.speaking.includes(id));
  const burst = useRef<THREE.Mesh>(null), outfit = useMemo(() => ({ id, color, hair, skin, look }), [id, color, hair, skin, look]);
  useFrame(() => {
    // A gold ring sweeps up from the ground on a new level.
    const up = (performance.now() - body.levelAt) / LEVEL_MS, ring = burst.current!;
    ring.visible = up < 1;
    if (up >= 1) return;
    ring.position.y = 0.1 + up * 2;
    ring.scale.setScalar(1 + up * 0.8);
    (ring.material as THREE.MeshBasicMaterial).opacity = 1 - up;
  });
  return (
    <Student outfit={outfit} body={body} warden={!!guardian}>
      <mesh ref={burst} geometry={RING} rotation-x={-Math.PI / 2} visible={false}><meshBasicMaterial color="#ffd23f" transparent side={THREE.DoubleSide} toneMapped={false} depthWrite={false} /></mesh>
      <Nameplate name={survivor === istDay(campusNow() ?? Date.now()) ? `${name} · Survivor` : name} tag={`Lv ${level} · ${badge} · ${hostel}`} color={cosmetic(look, 'name')?.value} guardian={!!guardian} mine={body === me} body={body} speaks={speaks} />
      <Bubble id={id} body={body} />
      <Reaction id={id} />
    </Student>
  );
}

const GOLD = '#ffd76a';
const TAG_HEIGHT = 0.42, TAG_MIN_PX = 28, TAG_FAR = 45, TAG_FOOT = 2, SAT = 0.5, FULL = 3, ARRANGE_EVERY = 0.15;
const at = new THREE.Vector3(), BOTTOM = new THREE.Vector2(0.5, 0);

/** A tag on screen: how far away, its size in metres, and the raise it is heading for. */
interface Plate { sprite: THREE.Sprite; mine: boolean; /** Metres above the feet: lower for people who sit. */ foot: number; away: number; h: number; aspect: number; lift: number; hidden: boolean; full: (on: boolean) => void }
const plates = new Set<Plate>();
let arranged = 0;
/** Once for everybody: the nearest few tags are shown in full, and the rest make room for the ones in front of them. */
function arrange(camera: THREE.Camera, size: { width: number; height: number }) {
  const near = [...plates].sort((a, b) => a.away - b.away), scale = size.height / (2 * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2)));
  const sits = me.seat !== undefined || !!me.bus;
  for (const p of near) if (p.mine) p.full(!sits);
  near.filter((p) => !p.mine).forEach((p, i) => p.full(i < FULL && !sits));
  const seen = near.flatMap((p) => {
    p.sprite.parent!.getWorldPosition(at).y += p.foot;
    const px = scale / -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
    return px > 0 ? [{ p, px, x: (at.project(camera).x * size.width) / 2, y: (at.y * size.height) / 2, w: p.h * p.aspect * px, h: p.h * px }] : [];
  });
  stack(seen).forEach((lift, i) => {
    const { p, px } = seen[i]!;
    p.hidden = lift === null;
    if (lift !== null) p.lift = lift / px;
  });
}

/** Grows with distance so it never drops below TAG_MIN_PX tall, up to TAG_FAR metres away. */
function Nameplate({ name, tag, color, guardian, mine, body, speaks }: { name: string; guardian: boolean; tag: string; color?: string | undefined; mine: boolean; body: Body; /** In voice, right now. */ speaks: boolean }) {
  const ref = useRef<THREE.Sprite>(null), plate = useRef<Plate>(null);
  const [full, setFull] = useState(mine);
  const label = useMemo(() => makeLabel(name, { ...(full && { sub: tag }), bg: speaks ? 'rgba(22,120,62,0.96)' : 'rgba(8,14,28,0.92)', ...(color && { fg: color }), ...(guardian && { sub: full ? `GUARDIAN · ${tag}` : 'GUARDIAN', fg: GOLD, border: GOLD }), ...(speaks && { border: '#7dffa8' }) }), [name, tag, color, full, speaks, guardian]);
  useEffect(() => () => label.texture.dispose(), [label]);
  useEffect(() => {
    const p: Plate = { sprite: ref.current!, mine, foot: TAG_FOOT, away: 0, h: TAG_HEIGHT, aspect: 1, lift: 0, hidden: false, full: setFull };
    plate.current = p;
    plates.add(p);
    return () => { plates.delete(p); };
  }, [mine]);
  useFrame(({ camera, size, clock }, dt) => {
    const p = plate.current, sprite = ref.current!;
    if (!p) return;
    p.away = sprite.parent!.getWorldPosition(at).distanceTo(camera.position);
    const metresPerPx = (2 * Math.min(TAG_FAR, p.away) * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2))) / size.height;
    // Without its second line a tag is only as tall as the name.
    // From a seat everyone is close, so tags are all small, and your own is not needed.
    const h = (me.seat === undefined && !me.bus ? Math.max(TAG_HEIGHT, TAG_MIN_PX * metresPerPx) : TAG_MIN_PX * metresPerPx) * (full || guardian ? 1 : 0.7), foot = TAG_FOOT - (body.seat === undefined && !body.bus ? 0 : SAT);
    Object.assign(p, { h, foot, aspect: label.aspect });
    sprite.scale.set(h * label.aspect, h, 1);
    if (Math.abs(clock.elapsedTime - arranged) > ARRANGE_EVERY) { arranged = clock.elapsedTime; arrange(camera, size); }
    sprite.userData.foot = foot; // for the group photo
    sprite.visible = !p.hidden && !(mine && (me.seat !== undefined || inFeeHall(me.x, me.z))); // indoors the camera is so close that your own name would hide the counters
    sprite.position.y += (foot + p.lift - sprite.position.y) * (1 - Math.exp(-14 * Math.min(dt, 0.1)));
  });
  return (
    <sprite ref={ref} name="nameplate" position={[0, TAG_FOOT, 0]} center={BOTTOM}>
      <spriteMaterial key={label.texture.uuid} map={label.texture} toneMapped={false} depthWrite={false} />
    </sprite>
  );
}

/** To the right of the head, where it covers no words. */
const BESIDE = new THREE.Vector2(-0.7, 0.5);
const faces = new Map<number, ReturnType<typeof makeLabel>>();
/** Rises over the head and fades. */
function Reaction({ id }: { id: number }) {
  const shown = useStore((s) => s.reactions[id]), ref = useRef<THREE.Sprite>(null), start = useMemo(() => performance.now(), [shown]);
  useFrame(() => {
    const k = (performance.now() - start) / 2600, s = ref.current;
    if (!s) return;
    s.position.y = 1.5 + k * 0.7;
    s.scale.setScalar(0.42 * Math.min(1, k * 9));
    s.material.opacity = Math.min(1, (1 - k) * 2.5);
  });
  if (!shown) return null;
  const face = faces.get(shown.n) ?? makeLabel(REACTIONS[shown.n]!.icon, { bg: 'rgba(0,0,0,0)', size: 96 });
  faces.set(shown.n, face);
  return <sprite ref={ref} position={[0, 1.5, 0]} scale={0} center={BESIDE} renderOrder={1}><spriteMaterial map={face.texture} toneMapped={false} depthWrite={false} depthTest={false} /></sprite>;
}

interface Talk { el: HTMLElement; key: number; body: Body; w: number; h: number }
const talks = new Set<Talk>();
let spread = -1, measured = -1;
/** The panels at the top left and right, in pixels from the edges. */
const corners = { left: 0, right: 0, low: 0 };
function measureCorners(width: number) {
  Object.assign(corners, { left: 0, right: 0, low: 0 });
  for (const e of document.querySelectorAll('.hud [data-corner]')) {
    const r = e.getBoundingClientRect(), k = r.left < width / 2 ? 'left' : 'right';
    corners[k] = k === 'left' ? r.right : width - r.left;
    corners.low = Math.max(corners.low, r.bottom);
  }
}
/** Once a frame: every bubble above the name tags and clear of the others. The newest stays closest to its speaker; one that would leave the screen is only in the chat. */
function spreadBubbles(camera: THREE.Camera, { width, height }: { width: number; height: number }) {
  if (spread - measured > 0.5 || spread < measured) { measured = spread; measureCorners(width); }
  const taken: Box[] = [], scale = (height / 2) * camera.projectionMatrix.elements[5]!;
  const on = (v: THREE.Vector3) => {
    const px = scale / -v.clone().applyMatrix4(camera.matrixWorldInverse).z;
    return px > 0 ? { px, x: (v.project(camera).x * width) / 2, y: (v.y * height) / 2 } : undefined;
  };
  for (const { sprite, h, aspect } of plates) {
    const p = sprite.visible && on(sprite.getWorldPosition(at));
    if (p) taken.push({ x: p.x, y: p.y, w: h * aspect * p.px, h: h * p.px });
  }
  const list = [...talks].sort((a, b) => b.key - a.key).flatMap((t) => {
    const { body, w, h } = t, p = body.y > -50 && on(at.set(body.x, body.y + (body.seat === undefined && !body.bus ? 2 : 1.5), body.z));
    t.el.style.visibility = 'hidden';
    if (!p || Math.abs(p.x) > width / 2 || p.px * TAG_FAR < scale) return [];
    // Up where the panels in the corners are, it keeps between them.
    const [l, r] = p.y + h > height / 2 - corners.low - 60 ? [corners.left, corners.right] : [0, 0], half = width / 2 - w / 2 - 8;
    return [{ t, x: Math.min(half - r, Math.max(l - half, p.x)), y: p.y + 6, w, h }];
  });
  stack(list, taken, height / 2 - 6).forEach((lift, i) => {
    const { t, x, y, w, h } = list[i]!;
    if (lift === null) return;
    t.el.style.visibility = 'visible';
    t.el.style.transform = `translate(${Math.round(width / 2 + x - w / 2)}px, ${Math.round(height / 2 - y - lift - h)}px)`;
  });
}

/** What someone says, over their head. Page text and not a picture, because the smoothing of the 3D view eats small letters. */
export function Bubble({ id, body }: { id: number; body: Body }) {
  // Listeners already see the story in large letters.
  const said = useStore((s) => (s.camp.story === id && s.camp.seats.includes(s.myId) ? undefined : s.bubbles[id]));
  useEffect(() => {
    if (!said) return;
    const el = document.createElement('p');
    el.className = 'bubble';
    el.ariaHidden = 'true'; // the chat already reads it out
    el.textContent = said.text;
    document.body.append(el);
    const t: Talk = { el, key: said.key, body, w: el.offsetWidth, h: el.offsetHeight };
    talks.add(t);
    return () => { talks.delete(t); el.remove(); };
  }, [said, body]);
  useFrame(({ camera, size, clock }) => { if (said && spread !== clock.elapsedTime) { spread = clock.elapsedTime; spreadBubbles(camera, size); } });
  return null;
}
