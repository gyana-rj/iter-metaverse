import { BUS, BUSES, OUTSIDE, type BusNo, busPath } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { get } from '../store.ts';
import { Sign } from '../world/Buildings.tsx';
import { Loaded } from '../world/HeroGate.tsx';
import { box, merge, tint } from '../world/geo.ts';
import { canvasTexture, makeLabel } from '../world/labels.ts';
import { hiss, horn, hum } from './sound.ts';
import { buses, onRoad, stepBuses } from './state.ts';

/** Built by assets/blender/bus.py; the places below are the ones it names. */
const URL = `${import.meta.env.BASE_URL}models/bus.glb`;
const WHEELS = [[2.6, 1.05], [2.6, -1.05], [-2.4, 1.05], [-2.4, -1.05]] as const, STEER_AT = [3.36, 1.36, 0.5] as const, HINGE = { front: 3.8, rear: 3.17, z: -1.1, swing: 1.4 } as const;
const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }), cabin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: '#ffd9a0', emissiveIntensity: 0 });
const pane = new THREE.MeshStandardMaterial({ color: '#8fa6b2', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
const lit = (color: string, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });
const LAMPS = {
  lamp_front: lit('#fff3d6', 1.8), lamp_tail: lit('#ff2a1c', 1.1), lamp_brake: lit('#ff3a26', 1.9), lamp_left: lit('#ffa02a', 1.7), lamp_right: lit('#ffa02a', 1.7), lamp_inside: lit('#fff0cf', 1.5),
} as const;
type Lamp = keyof typeof LAMPS;

/** Yellow and blue, 8 m long, facing +x. Shown until the model has loaded, or if it cannot. */
function plain() {
  const YELLOW = '#e0b52c', BLUE = '#1b4c9e', GLASS = '#26323d', parts: THREE.BufferGeometry[] = [];
  const add = (color: string, w: number, h: number, d: number, x: number, y: number, z = 0) => parts.push(tint(box(w, h, d, x, y, z), color));
  add(YELLOW, 8, 1.15, 2.2, 0, 1);
  add(YELLOW, 7.9, 1.1, 2.1, 0, 2.1);
  add('#f1efe6', 7.7, 0.16, 1.95, 0, 2.72);
  add(BLUE, 8.02, 0.22, 2.23, 0, 1.36);
  add('#2b2f34', 7.8, 0.2, 2.1, 0, 0.42);
  for (const z of [-1.06, 1.06]) for (let i = 0; i < 7; i++) add(GLASS, 0.86, 0.72, 0.03, -3.3 + i * 0.98, 2.08, z);
  add('#33404b', 0.8, 1.75, 0.03, 3.45, 1.55, -1.115); // passenger door, on the kerb side
  add(GLASS, 0.03, 0.95, 1.9, 3.96, 2.05);
  add(GLASS, 0.03, 0.6, 1.7, -3.96, 2.15);
  add(BLUE, 0.05, 0.24, 1.7, 3.97, 2.62);
  add('#c9ced2', 0.1, 0.16, 2.2, 4.02, 0.55);
  for (const z of [-0.8, 0.8]) {
    add('#fff6dc', 0.05, 0.2, 0.32, 4.01, 0.86, z);
    add('#b3261e', 0.05, 0.26, 0.2, -4.01, 0.95, z);
    add('#23272c', 0.1, 0.34, 0.16, 4.1, 2, z * 1.55);
  }
  for (const x of [-2.4, 2.6]) for (const z of [-0.98, 0.98]) {
    parts.push(tint(new THREE.CylinderGeometry(0.46, 0.46, 0.3, 16).rotateX(Math.PI / 2).translate(x, 0.46, z), '#17191c'));
    parts.push(tint(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 10).rotateX(Math.PI / 2).translate(x, 0.46, z), '#b9bec3'));
  }
  return merge(parts);
}

type At = (b: BusNo, k: number, m: THREE.Matrix4) => boolean | void;
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);
/** One part of both buses in one draw call. `at` gives its place in a bus, or nothing while it is not there. */
class Part {
  mesh: THREE.InstancedMesh;
  private at: At | undefined;
  private each: number;
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, at?: At, each = 1, shadow = false) {
    this.at = at;
    this.each = each;
    this.mesh = new THREE.InstancedMesh(geometry, material, each * BUSES.length);
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = shadow;
  }
  put(frames: readonly THREE.Matrix4[], own: THREE.Matrix4) {
    let any = false;
    for (const b of BUSES) for (let k = 0; k < this.each; k++) {
      own.identity();
      const there = buses[b]!.leg !== 'gone' && this.at?.(b, k, own) !== false;
      any ||= there;
      this.mesh.setMatrixAt(b * this.each + k, there ? own.premultiply(frames[b]!) : NONE);
    }
    this.mesh.visible = any;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (any) this.mesh.computeBoundingSphere();
  }
}
const spin = new THREE.Matrix4(), dark = () => get().evening, frames = BUSES.map(() => new THREE.Matrix4()), own = new THREE.Matrix4();
/** Its lettering, the board over the windscreen, and the light of the headlamps on the road. */
function extras() {
  const name = makeLabel("SIKSHA 'O' ANUSANDHAN", { bg: 'rgba(0,0,0,0)', fg: '#ffffff', size: 48 });
  const sides = merge([1, -1].map((k) => new THREE.PlaneGeometry(5, 0.42).rotateY(k > 0 ? 0 : Math.PI).translate(-0.4, 1.05, k * 1.122)));
  const boards = BUSES.map((b) => new Part(new THREE.PlaneGeometry(1.62, 0.2).rotateY(Math.PI / 2).translate(4.068, 2.478, 0), new THREE.MeshBasicMaterial({
    map: canvasTexture(648, 80, (c) => { c.fillStyle = '#10131a'; c.fillRect(0, 0, 648, 80); c.fillStyle = '#ffb52e'; c.font = '600 46px "Avenir Next", "Segoe UI", Roboto, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`${b + 1}   ITER – MAIN GATE – CITY`, 324, 43); }),
  }), (n) => n === b));
  const glow = canvasTexture(64, 128, (c) => { const r = c.createRadialGradient(32, 104, 4, 32, 60, 62); r.addColorStop(0, 'rgba(255,240,205,0.42)'); r.addColorStop(0.5, 'rgba(255,232,185,0.2)'); r.addColorStop(1, 'rgba(255,225,170,0)'); c.fillStyle = r; c.fillRect(0, 0, 64, 128); const w = c.createLinearGradient(0, 0, 64, 0); w.addColorStop(0, 'rgba(0,0,0,0)'); w.addColorStop(0.5, '#000'); w.addColorStop(1, 'rgba(0,0,0,0)'); c.globalCompositeOperation = 'destination-in'; c.fillStyle = w; c.fillRect(0, 0, 64, 128); });
  const beam = new Part(new THREE.PlaneGeometry(5, 11).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2).translate(9.2, 0.1, 0), new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), (b) => buses[b]!.engine && dark());
  return [new Part(sides, new THREE.MeshStandardMaterial({ map: name.texture, transparent: true, roughness: 0.5, depthWrite: false })), ...boards, beam];
}
const blinks = () => performance.now() % 760 < 420;

function usePut(parts: readonly Part[]) {
  const still = useRef('');
  useFrame(() => {
    // Parked buses with nothing going on are left as they are.
    const now = buses.map((d) => `${d.leg}${d.doors}${d.inside}${d.engine}${d.brake}`).join() + dark();
    if (now === still.current && !buses.some((d) => onRoad(d) || d.blink)) return;
    still.current = now;
    for (const p of parts) p.put(frames, own);
  }, -1);
}
function PlainBuses() {
  const parts = useMemo(() => [new Part(plain(), body, undefined, 1, true)], []);
  usePut(parts);
  return parts.map((p, i) => <primitive key={i} object={p.mesh} />);
}
function ModelBuses() {
  const nodes = useGLTF(URL, false, false).nodes as unknown as Record<string, THREE.Mesh>; // no Draco or Meshopt: drei would fetch the decoder from a CDN
  const parts = useMemo(() => {
    const g = (n: string) => nodes[n]!.geometry, swing = (b: BusNo, way: number) => { const k = buses[b]!.doors; return way * HINGE.swing * k * k * (3 - 2 * k); };
    const shows: Record<Lamp, (b: BusNo) => boolean> = {
      lamp_front: (b) => buses[b]!.engine && dark(), lamp_tail: (b) => buses[b]!.engine && dark(), lamp_brake: (b) => buses[b]!.engine && buses[b]!.brake,
      lamp_left: (b) => (buses[b]!.blink > 0 || buses[b]!.waits) && blinks(), lamp_right: (b) => (buses[b]!.blink < 0 || buses[b]!.waits) && blinks(), lamp_inside: (b) => buses[b]!.inside && (dark() || !onRoad(buses[b]!)),
    };
    return [
      new Part(g('bus'), body, undefined, 1, true), new Part(g('inside'), cabin),
      new Part(g('wheel'), body, (b, k, m) => {
        const [x, side] = WHEELS[k]!, { s, pose, leg } = buses[b]!, back = leg === 'in' ? busPath(b, 'in').back : Infinity, rolled = s > back ? 2 * back - s : s, left = side > 0;
        m.makeTranslation(x, BUS.wheel, -side).multiply(spin.makeRotationY((k < 2 ? pose.steer : 0) + (left ? 0 : Math.PI))).multiply(spin.makeRotationZ(((left ? -1 : 1) * rolled) / BUS.wheel));
      }, 4, true),
      new Part(g('steering'), body, (b, _, m) => { m.makeTranslation(...STEER_AT).multiply(spin.makeRotationZ(0.6)).multiply(spin.makeRotationY(buses[b]!.pose.steer * 5)); }),
      new Part(g('door_front'), body, (b, _, m) => { m.makeTranslation(HINGE.front, 0, HINGE.z).multiply(spin.makeRotationY(swing(b, 1))); }),
      new Part(g('door_rear'), body, (b, _, m) => { m.makeTranslation(HINGE.rear, 0, HINGE.z).multiply(spin.makeRotationY(swing(b, -1))); }),
      ...(Object.keys(LAMPS) as Lamp[]).map((n) => new Part(g(n), LAMPS[n], (b) => shows[n](b))),
      new Part(g('glass'), pane),
    ];
  }, [nodes]);
  useFrame(() => { cabin.emissiveIntensity = dark() && buses.some((d) => d.inside) ? 0.5 : 0; });
  usePut(parts);
  return parts.map((p, i) => <primitive key={i} object={p.mesh} />);
}

/** The two college buses, wherever the server has them. */
export function Buses() {
  const others = useMemo(extras, []), next = useRef(0), open = useRef([0, 0]), ran = useRef([true, true]);
  useFrame((_, dt) => {
    stepBuses(Math.min(dt, 0.1));
    for (const b of BUSES) {
      const { pose, doors, engine, leg } = buses[b]!;
      if (engine && !ran.current[b] && leg === 'parked') horn(b); // last call
      ran.current[b] = engine;
      frames[b]!.makeRotationY(pose.yaw - Math.PI / 2).setPosition(pose.x, 0, pose.z);
      const way = Math.sign(doors - open.current[b]!);
      if (way && (open.current[b] === 0 || open.current[b] === 1)) hiss(b);
      open.current[b] = doors;
    }
    if (performance.now() > next.current) { next.current = performance.now() + 200; hum(); }
  }, -2);
  usePut(others);
  return <group name="buses"><Sign text="COLLEGE BUSES ONLY" x={OUTSIDE.gap[0] - OUTSIDE.half - 1.8} y={1.35} z={OUTSIDE.gap[1] + 0.17} yaw={0} width={2.6} height={0.42} bg="#b4291f" /><Loaded plain={<PlainBuses />}><ModelBuses /></Loaded>{others.map((p, i) => <primitive key={i} object={p.mesh} />)}</group>;
}
