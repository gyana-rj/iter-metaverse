import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { type AnyMove, type Hunter, type Skeleton, movesOf, stance } from '../src/woods/prowl.ts';

const file = new URL('../public/models/hunters.glb', import.meta.url), glb = readFileSync(file);
interface Node { name: string; children?: number[]; translation?: number[]; rotation?: number[] }
const doc = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as { nodes: Node[]; meshes: { name: string }[] };

function skeleton(h: Hunter): Skeleton {
  const out: Skeleton = new Map(), one = new Vector3(1, 1, 1);
  const walk = (i: number, up: Matrix4, parent?: string) => {
    const n = doc.nodes[i]!, m = up.clone().multiply(new Matrix4().compose(new Vector3(...(n.translation ?? [])), new Quaternion(...(n.rotation ?? [])), one)), name = n.name.replace(/\.\d+$/, ''), bone = parent !== undefined || name === 'root';
    if (bone) out.set(name, { at: new Vector3().setFromMatrixPosition(m), parent });
    for (const c of n.children ?? []) walk(c, m, bone ? name : undefined);
  };
  walk(doc.nodes.findIndex((n) => n.name === `${h}_rig`), new Matrix4());
  return out;
}
/** Where every joint is over the ground, counted from where the move began. */
function joints(bones: Skeleton, s: ReturnType<typeof stance>) {
  const at = new Map<string, Vector3>(), turn = new Map<string, Quaternion>(), yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s.yaw);
  const get = (b: string): Vector3 => {
    if (at.has(b)) return at.get(b)!;
    const { at: rest, parent } = bones.get(b)!, own = s.turns.get(b) ?? new Quaternion();
    if (parent) { const p = get(parent); at.set(b, rest.clone().sub(bones.get(parent)!.at).applyQuaternion(turn.get(parent)!).add(p)); turn.set(b, turn.get(parent)!.clone().multiply(own)); }
    else { at.set(b, rest.clone().add(s.hips)); turn.set(b, own.clone()); }
    return at.get(b)!;
  };
  for (const b of bones.keys()) get(b);
  for (const p of at.values()) p.applyQuaternion(yaw).add(new Vector3(0, 0, s.travel));
  return at;
}

test('hunters.glb has both animals, near and far, and stays under 1.5 MB with its picture', () => {
  for (const n of ['werewolf', 'werewolf_far', 'bear', 'bear_far']) assert.ok(doc.meshes.some((m) => m.name === n), n);
  assert.ok(glb.length + readFileSync(new URL('../public/textures/hunters.webp', import.meta.url)).length <= 1_500_000);
});
for (const h of ['werewolf', 'bear'] as const) for (const [name, m] of Object.entries(movesOf(h))) test(`${h} ${name}: a foot that is down stays where it is, and nothing breaks`, () => {
  const bones = skeleton(h), N = 240, held = new Map<string, Vector3>();
  let slip = 0, low = 0, jump = 0, before: Map<string, Vector3> | undefined;
  for (let i = 0; i <= N; i++) {
    const s = stance(h, name as AnyMove, (m!.long * i) / N, bones), at = joints(bones, s);
    for (const p of at.values()) assert.ok(Number.isFinite(p.x + p.y + p.z));
    for (const l of ['hind_l', 'hind_r', 'fore_l', 'fore_r']) {
      const p = at.get(`${l.slice(0, 4)}_d_${l.slice(5)}`)!;
      low = Math.min(low, p.y - 0.0);
      if (!s.down.includes(l as never)) { held.delete(l); continue; }
      const first = held.get(l);
      if (first) slip = Math.max(slip, Math.hypot(p.x - first.x, p.z - first.z)); else held.set(l, p.clone());
    }
    if (before) for (const [b, p] of at) jump = Math.max(jump, p.distanceTo(before.get(b)!) / (m!.long / N));
    before = at;
  }
  assert.ok(slip < 0.02, `slips ${slip.toFixed(3)} m`);
  assert.ok(low > -0.02, `foot ${low.toFixed(3)} m under the ground`);
  assert.ok(jump < 45, `a joint moves at ${jump.toFixed(0)} m/s`);
});
