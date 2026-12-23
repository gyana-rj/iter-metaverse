import { ANIM, cosmetic, type Look, type PlayerInfo } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { type Body, angleDelta } from '../net.ts';
import { box, merge, tint } from '../world/geo.ts';
import { makeLabel } from '../world/labels.ts';
import { scooterGeometry } from '../world/scooter.ts';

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

export interface AvatarProps { info: PlayerInfo; body: Body }

export function Avatar({ info: { id, color, name, badge, hostel, level, look }, body }: AvatarProps) {
  const root = useRef<THREE.Group>(null), hips = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Mesh>(null), armR = useRef<THREE.Mesh>(null), legL = useRef<THREE.Mesh>(null), legR = useRef<THREE.Mesh>(null);
  const phase = useRef(0), bike = useRef<THREE.Mesh>(null), burst = useRef<THREE.Mesh>(null);
  const parts = useMemo(() => bodyParts(color, id, look), [color, id, look]);
  useEffect(() => () => Object.values(parts).forEach((g) => g.dispose()), [parts]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1), k = 1 - Math.exp(-14 * dt), now = performance.now(), t = now / 1000;
    const r = root.current!, h = hips.current!;
    r.position.set(body.x, body.y, body.z);
    const turned = angleDelta(r.rotation.y, body.yaw) * k;
    r.rotation.y += turned;
    // Lean into bends while riding.
    const lean = body.riding && dt > 0 ? Math.max(-0.35, Math.min(0.35, (-turned / dt) * 0.2)) : 0;
    r.rotation.z += (lean - r.rotation.z) * (1 - Math.exp(-7 * dt));
    bike.current!.visible = body.riding;
    // A gold ring sweeps up from the ground on a new level.
    const up = (now - body.levelAt) / LEVEL_MS, ring = burst.current!;
    ring.visible = up < 1;
    if (up < 1) {
      ring.position.y = 0.1 + up * 2;
      ring.scale.setScalar(1 + up * 0.8);
      (ring.material as THREE.MeshBasicMaterial).opacity = 1 - up;
    }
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
    <group ref={root}>
      <group ref={hips}>
        <mesh geometry={parts.torso} material={paint} castShadow />
        <mesh ref={armL} geometry={parts.arm} material={paint} position={[0.3, 1.36, 0]} castShadow />
        <mesh ref={armR} geometry={parts.arm} material={paint} position={[-0.3, 1.36, 0]} castShadow />
        <mesh ref={legL} geometry={parts.leg} material={paint} position={[0.12, 0.8, 0]} castShadow />
        <mesh ref={legR} geometry={parts.leg} material={paint} position={[-0.12, 0.8, 0]} castShadow />
      </group>
      <mesh ref={bike} geometry={scooterFor(cosmetic(look, 'scooter')?.value)} material={paint} visible={false} castShadow />
      <mesh ref={burst} rotation-x={-Math.PI / 2} visible={false}><ringGeometry args={[0.55, 0.75, 32]} /><meshBasicMaterial color="#ffd23f" transparent side={THREE.DoubleSide} toneMapped={false} depthWrite={false} /></mesh>
      <Nameplate name={name} tag={`Lv ${level} · ${badge} · ${hostel}`} color={cosmetic(look, 'name')?.value} />
      <Bubble id={id} />
    </group>
  );
}

const TAG_HEIGHT = 0.42, TAG_MIN_PX = 28, TAG_FAR = 45;
const at = new THREE.Vector3(), BOTTOM = new THREE.Vector2(0.5, 0);

/** Grows with distance so it never drops below TAG_MIN_PX tall, up to TAG_FAR metres away. */
function Nameplate({ name, tag, color }: { name: string; tag: string; color?: string | undefined }) {
  const ref = useRef<THREE.Sprite>(null);
  const label = useMemo(() => makeLabel(name, { sub: tag, bg: 'rgba(8,14,28,0.92)', ...(color && { fg: color }) }), [name, tag, color]);
  useEffect(() => () => label.texture.dispose(), [label]);
  useFrame(({ camera, size }) => {
    const away = Math.min(TAG_FAR, ref.current!.getWorldPosition(at).distanceTo(camera.position));
    const metresPerPx = (2 * away * Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2))) / size.height;
    const h = Math.max(TAG_HEIGHT, TAG_MIN_PX * metresPerPx);
    ref.current!.scale.set(h * label.aspect, h, 1);
  });
  return (
    <sprite ref={ref} position={[0, 2, 0]} center={BOTTOM}>
      <spriteMaterial map={label.texture} toneMapped={false} depthWrite={false} />
    </sprite>
  );
}

function Bubble({ id }: { id: number }) {
  const text = useStore((s) => s.bubbles[id]?.text);
  const label = useMemo(() => (text ? makeLabel(text, { bg: '#fffaf0', fg: '#14213a', border: '#14213a', maxWidth: 640, radius: 30, size: 44 }) : null), [text]);
  useEffect(() => () => label?.texture.dispose(), [label]);
  if (!label) return null;
  const h = 0.36 * label.lines + 0.16;
  return (
    <sprite position={[0, 2.5 + h / 2, 0]} scale={[h * label.aspect, h, 1]} renderOrder={2}>
      <spriteMaterial key={label.texture.uuid} map={label.texture} toneMapped={false} depthWrite={false} depthTest={false} />
    </sprite>
  );
}
