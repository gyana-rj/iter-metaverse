import { COSMETICS, cosmetic, type Look, type Profile } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

/** Built by assets/blender/student.py and scooter.py. */
const url = (n: string) => `${import.meta.env.BASE_URL}models/${n}.glb`, URLS = ['student', 'scooter'].map(url);
export type Outfit = Pick<Profile, 'color' | 'hair' | 'skin'> & { look: Look; id: number };

/** What the game may recolour, by the number baked into each vertex. Same order as in assets/blender/smooth.py. */
export const REGIONS = ['fixed', 'cloth', 'skin', 'jeans', 'cap', 'pattern', 'paint', 'brow', 'lip'] as const;
export type Tints = Partial<Record<(typeof REGIONS)[number], string>>;
const JEANS = ['#46597f', '#4b4d55', '#6b86ad'];

export interface Bone { name: string; parent: string | null; /** Where it sits in the model. */ rest: THREE.Matrix4 }
interface Piece { geometry: THREE.BufferGeometry; joints: (i: number, k: number) => number; weights: (i: number, k: number) => number }
export interface Kit { bones: Bone[]; pieces: Record<string, Piece[]>; grip: THREE.Vector3 }

const DOWN = new THREE.Vector3(0, -1, 0);
/** Limbs are turned so that zero rotation hangs them straight down, whatever pose they were modelled in. */
const NEXT: Record<string, string> = { upper_arm: 'lower_arm', lower_arm: 'hand', hand: '', upper_leg: 'lower_leg', lower_leg: 'foot' };

let kit: Kit | undefined;
/** Adds a part that follows one bone. */
const stiff = (pieces: Kit['pieces'], index: Map<string, number>, name: string, geometry: THREE.BufferGeometry, bone: string) =>
  (pieces[name] ??= []).push({ geometry, joints: (_, k) => (k ? 0 : index.get(bone)!), weights: (_, k) => (k ? 0 : 1) });
/** Everything worn on the student's skeleton in one file, whatever order its bones come in. */
function worn(scene: THREE.Object3D, index: Map<string, number>, pieces: Kit['pieces']) {
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (!m.isSkinnedMesh) return void stiff(pieces, index, m.name, m.geometry.clone().applyMatrix4(m.matrixWorld), 'head');
    const joints = m.geometry.getAttribute('skinIndex'), weights = m.geometry.getAttribute('skinWeight'), order = m.skeleton.bones.map((b) => index.get(b.name)!);
    // Two materials arrive as two meshes in a group named after the object.
    (pieces[(/^student(_far)?$/.test(m.parent!.name) ? m.parent! : m).name] ??= []).push({ geometry: m.geometry, joints: (i, k) => order[joints.getComponent(i, k)]!, weights: (i, k) => weights.getComponent(i, k) });
  });
}
function open(student: THREE.Object3D, scooter: THREE.Object3D): Kit {
  student.updateMatrixWorld(true);
  scooter.updateMatrixWorld(true);
  const pieces: Kit['pieces'] = {}, found: THREE.Bone[] = [];
  student.traverse((o) => { if ((o as THREE.Bone).isBone) found.push(o as THREE.Bone); });
  const at = (name: string) => new THREE.Vector3().setFromMatrixPosition(found.find((b) => b.name === name)!.matrixWorld);
  const bones: Bone[] = found.map((b) => {
    const side = b.name.slice(-2), part = b.name.slice(0, -2), turn = new THREE.Quaternion();
    const from = part === 'hand' ? at(`lower_arm${side}`) : at(b.name), to = part === 'hand' ? at(b.name) : NEXT[part] && at(NEXT[part] + side);
    if (to) turn.setFromUnitVectors(DOWN, to.sub(from).normalize());
    return { name: b.name, parent: (b.parent as THREE.Bone).isBone ? b.parent!.name : null, rest: new THREE.Matrix4().compose(at(b.name), turn, new THREE.Vector3(1, 1, 1)) };
  });
  const index = new Map(bones.map((b, i) => [b.name, i]));
  worn(student, index, pieces);

  const node = (name: string) => scooter.getObjectByName(name)!, front = node('wheel_front').matrixWorld, rear = node('wheel_rear').matrixWorld;
  for (const [name, parent, rest] of [['scooter', null, new THREE.Matrix4()], ['steer', 'scooter', node('steer').matrixWorld], ['wheel_front', 'steer', front], ['wheel_rear', 'scooter', rear], ['stand', 'scooter', node('stand').matrixWorld]] as const) {
    index.set(name, bones.length);
    bones.push({ name, parent, rest: rest.clone() });
  }
  for (const far of ['', '_far']) for (const [part, bone, to] of [['body', 'scooter', node('body').matrixWorld], ['steer', 'steer', node('steer').matrixWorld], ['wheel', 'wheel_front', front], ['wheel', 'wheel_rear', rear]] as const)
    stiff(pieces, index, `scooter${far}`, (node(part + far) as THREE.Mesh).geometry.clone().applyMatrix4(to), bone);
  stiff(pieces, index, 'scooter', (node('stand') as THREE.Mesh).geometry.clone().applyMatrix4(node('stand').matrixWorld), 'stand');
  return { bones, pieces, grip: new THREE.Vector3().setFromMatrixPosition(node('grip').matrixWorld) };
}

/** Both models, opened once. Suspends while they load and throws if they cannot. */
export function useKit(): Kit {
  const [student, scooter] = useGLTF(URLS, false, false) as unknown as { scene: THREE.Object3D }[]; // no Draco or Meshopt: drei would fetch the decoder from a CDN
  return (kit ??= open(student!.scene, scooter!.scene));
}

const dressers: Record<string, Kit> = {};
/** The same kit with more clothes from another file made on the student's skeleton. */
function useWorn(base: Kit, file: string): Kit {
  const { scene } = useGLTF(url(file), false, false) as unknown as { scene: THREE.Object3D };
  if (dressers[file]) return dressers[file];
  const pieces = { ...base.pieces };
  scene.updateMatrixWorld(true);
  worn(scene, new Map(base.bones.map((b, i) => [b.name, i])), pieces);
  return (dressers[file] = { ...base, pieces });
}
/** With the uniforms from assets/blender/guard.py. */
export const useGuards = () => useWorn(useKit(), 'guard');
/** With the uniforms and the clothes from assets/blender/keepers.py. */
export const useKeepers = () => useWorn(useGuards(), 'keepers');

let warden: Kit | undefined;
/** With the costume from assets/blender/guardian.py, and the bones that move it. */
export function useWarden(): Kit {
  const base = useKit(), { scene } = useGLTF(url('guardian'), false, false) as unknown as { scene: THREE.Object3D };
  if (warden) return warden;
  trinkets(base);
  scene.updateMatrixWorld(true);
  const bones = [...base.bones], pieces = { ...base.pieces }, known = new Set(bones.map((b) => b.name));
  scene.traverse((o) => { if ((o as THREE.Bone).isBone && !known.has(o.name)) bones.push({ name: o.name, parent: (o.parent as THREE.Bone).isBone ? o.parent!.name : null, rest: new THREE.Matrix4().setPosition(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)) }); });
  worn(scene, new Map(bones.map((b, i) => [b.name, i])), pieces);
  made.set(pieces, true);
  return (warden = { ...base, bones, pieces });
}

/** Merges pieces into one geometry with its colours baked in, so a whole player is one draw call. */
export function assemble(k: Kit, names: readonly string[], tints: Tints) {
  const parts = names.flatMap((n) => { if (!k.pieces[n]) throw new Error(`No ${n} in the model`); return k.pieces[n]; });
  const count = parts.reduce((n, p) => n + p.geometry.getAttribute('position').count, 0), size = parts.reduce((n, p) => n + p.geometry.index!.count, 0);
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Uint16Array(count * 3), joints = new Uint8Array(count * 4), weights = new Float32Array(count * 4), index = new Uint16Array(size);
  const tint = REGIONS.map((r) => new THREE.Color(tints[r] ?? '#ffffff').toArray());
  let v = 0, f = 0;
  for (const { geometry: g, joints: joint, weights: weight } of parts) {
    const [p, n, c, region] = ['position', 'normal', 'color', '_region'].map((a) => g.getAttribute(a)) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];
    for (let i = 0; i < p.count; i++) {
      const t = tint[Math.round(region.getX(i))]!, o = v + i;
      for (let a = 0; a < 3; a++) {
        position[o * 3 + a] = p.getComponent(i, a);
        normal[o * 3 + a] = n.getComponent(i, a);
        color[o * 3 + a] = Math.min(1, c.getComponent(i, a) * t[a]!) * 65535;
      }
      for (let a = 0; a < 4; a++) {
        joints[o * 4 + a] = joint(i, a);
        weights[o * 4 + a] = weight(i, a);
      }
    }
    for (let i = 0; i < g.index!.count; i++) index[f + i] = g.index!.getX(i) + v;
    v += p.count;
    f += g.index!.count;
  }
  const out = new THREE.BufferGeometry();
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3, true));
  out.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  return out;
}

const DEEP = 0.075; // how bright the darkest skins are
/** Brows and lips: near black and a shade of the skin, but on the darkest skins the lips are lighter instead, and rosy, or the mouth would vanish. */
export function face(skin: string) {
  const c = new THREE.Color(skin), dark = c.r * 0.3 + c.g * 0.6 + c.b * 0.1 < DEEP;
  return { brow: dark ? '#050303' : '#1f1713', lip: `#${(dark ? c.lerp(new THREE.Color('#c4706a'), 0.38) : c.multiplyScalar(0.38)).getHexString()}` };
}

const made = new WeakMap<Kit['pieces'], true>();
/** Hair clips, sunglasses and bindis: a few small shapes, placed on whatever face and hair the model has. */
export function trinkets(k: Kit) {
  if (made.has(k.pieces)) return;
  made.set(k.pieces, true);
  const head = k.bones.findIndex((b) => b.name === 'head'), eyes = new THREE.Vector3().setFromMatrixPosition(k.bones.find((b) => b.name === 'eyes')!.rest);
  /** The vertex of some pieces that lies furthest in a direction, among those close to a height. */
  const furthest = (names: string, dir: THREE.Vector3, y: number, near: number) => {
    let best = -Infinity;
    const out = new THREE.Vector3(), v = new THREE.Vector3();
    for (const { geometry } of k.pieces[names] ?? []) { const p = geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p as THREE.BufferAttribute, i); const d = v.dot(dir); if (Math.abs(v.y - y) < near && d > best) { best = d; out.copy(v); } } }
    return out;
  };
  const add = (name: string, g: THREE.BufferGeometry, color: string) => {
    const n = g.getAttribute('position').count, c = new THREE.Color(color);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => c.toArray()).flat()), 3)).setAttribute('_region', new THREE.BufferAttribute(new Float32Array(n), 1));
    for (const far of ['', '_far']) (k.pieces[name + far] ??= []).push({ geometry: g, joints: (_, j) => (j ? 0 : head), weights: (_, j) => (j ? 0 : 1) });
  };
  const forward = new THREE.Vector3(0, 0, 1), z = furthest('student', forward, eyes.y, 0.012).z, value = (slot: string) => COSMETICS.find((c) => c.id === slot)!.value;
  for (const s of [-1, 1]) {
    add('shades', new THREE.SphereGeometry(0.027, 12, 8).scale(1, 0.82, 0.3).translate(s * 0.033, eyes.y - 0.002, z + 0.004), value('shades'));
    add('shades', new THREE.BoxGeometry(0.005, 0.007, 0.1).translate(s * 0.074, eyes.y + 0.006, z - 0.045), value('shades'));
    add('shades', new THREE.BoxGeometry(0.02, 0.007, 0.008).rotateY(s * 0.6).translate(s * 0.064, eyes.y + 0.006, z - 0.002), value('shades'));
  }
  add('shades', new THREE.BoxGeometry(0.02, 0.006, 0.006).translate(0, eyes.y + 0.004, z + 0.008), value('shades'));
  for (const s of [-1, 1]) {
    add('specs', new THREE.TorusGeometry(0.0235, 0.0024, 4, 14).scale(1, 0.86, 1).translate(s * 0.032, eyes.y - 0.001, z + 0.006), '#1b1c20');
    add('specs', new THREE.BoxGeometry(0.003, 0.004, 0.1).translate(s * 0.073, eyes.y + 0.006, z - 0.045), '#1b1c20');
  }
  add('specs', new THREE.BoxGeometry(0.02, 0.003, 0.003).translate(0, eyes.y + 0.003, z + 0.009), '#1b1c20');
  const brow = furthest('student', forward, eyes.y + 0.032, 0.012);
  add('bindi', new THREE.SphereGeometry(0.0062, 10, 6).scale(1, 1, 0.45).translate(0, eyes.y + 0.03, brow.z), value('bindi'));
  for (const hair of Object.keys(k.pieces).filter((n) => /^hair_(short|wavy|long)(_cap)?$/.test(n))) {
    const at = furthest(hair, new THREE.Vector3(0.8, 0.1, 0.6).normalize(), eyes.y + 0.045, 0.025);
    add(`clip ${hair}`, new THREE.BoxGeometry(0.05, 0.014, 0.012).rotateZ(-0.35).rotateY(0.9).translate(at.x + 0.003, at.y, at.z + 0.003), value('clip'));
    add(`clip ${hair}`, new THREE.SphereGeometry(0.0115, 8, 6).translate(at.x + 0.008, at.y + 0.004, at.z + 0.008), '#ffd84a');
  }
}

/** Everything one player wears. The far version carries its scooter with it, folded away until they ride. */
export function dress(k: Kit, { color, hair, skin, look, id }: Outfit, far: boolean) {
  const cap = cosmetic(look, 'cap'), pattern = cosmetic(look, 'pattern'), paint = cosmetic(look, 'scooter');
  trinkets(k);
  const hairs = `hair_${hair}${cap ? '_cap' : ''}`;
  const names = ['student', ...(look.shades ? ['shades'] : []), ...(look.bindi ? ['bindi'] : []), ...(look.clip ? [`clip ${hairs}`] : []), ...(pattern ? [pattern.id] : []), hairs, ...(cap ? ['cap'] : []), ...(far ? ['scooter'] : [])];
  return assemble(k, far ? names.map((n) => `${n}_far`) : names, { cloth: color, skin, ...face(skin), jeans: JEANS[Math.abs(id) % JEANS.length]!, ...(cap && { cap: cap.value }), ...(pattern && { pattern: pattern.value }), ...(paint && { paint: paint.value }) });
}

/** The Guardian: cloth and skin, and the gold that glows. With the hood up, only what shows under it. */
export function dressWarden(k: Kit, { hair, skin, look }: Outfit, far: boolean, hood: boolean) {
  const paint = cosmetic(look, 'scooter'), tail = (names: string[]) => (far ? names.map((n) => `${n}_far`) : names);
  const head = hood ? ['hair_short_cap', 'hood_up'] : [`hair_${hair}`, 'cowl', ...(look.clip ? [`clip hair_${hair}`] : [])];
  return {
    cloth: assemble(k, tail(['warden', 'rod', ...head, ...(look.shades ? ['shades'] : []), ...(look.bindi ? ['bindi'] : []), ...(far ? ['scooter'] : [])]), { skin, ...face(skin), ...(paint && { paint: paint.value }) }),
    gold: assemble(k, tail(['warden_gold', 'rod_gold', ...(hood ? ['hood_up_gold'] : [])]), {}),
  };
}

const scooters = new Map<string, THREE.BufferGeometry>();
/** One geometry per paint, shared by everyone who rides or parks it. */
export function scooterModel(k: Kit, paint = '#ffffff', far = false) {
  const key = paint + far, g = scooters.get(key) ?? assemble(k, [far ? 'scooter_far' : 'scooter'], { paint });
  scooters.set(key, g);
  return g;
}
