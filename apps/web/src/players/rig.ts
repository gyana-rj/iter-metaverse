import * as THREE from 'three';
import { LEG, type Pose } from './pose.ts';
import type { Bone, Kit } from './model.ts';

export const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
export const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 });

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const q = new THREE.Quaternion(), r = new THREE.Quaternion(), s = new THREE.Quaternion(), euler = new THREE.Euler(), v = new THREE.Vector3(), w = new THREE.Vector3(), aim = new THREE.Vector3();
const SIDES = ['l', 'r'] as const;
/** Where the wrist goes to hold a grip, and how the hand turns there. */
const HOLD = { back: 0.062, up: 0.034, elbowOut: 0.55, roll: 1.05, bend: -0.35 };

/** One player's bones. Several meshes may share them; no two players do. */
export class Rig {
  readonly root = new THREE.Group();
  readonly skeleton: THREE.Skeleton;
  private bone: Record<string, THREE.Bone> = {};
  private steerRest: THREE.Quaternion;
  private grip: THREE.Vector3;
  private arm: [number, number];

  constructor(kit: Kit) {
    const rest = new Map(kit.bones.map((b) => [b.name, b.rest]));
    const place = ({ name, parent, rest: m }: Bone) => {
      const o = (this.bone[name] = new THREE.Bone());
      (parent ? rest.get(parent)!.clone().invert() : new THREE.Matrix4()).multiply(m).decompose(o.position, o.quaternion, o.scale);
      return o;
    };
    const bones = kit.bones.map(place);
    kit.bones.forEach((b) => (b.parent ? this.bone[b.parent]! : this.root).add(this.bone[b.name]!));
    this.skeleton = new THREE.Skeleton(bones, kit.bones.map((b) => b.rest.clone().invert()));
    this.steerRest = this.bone.steer!.quaternion.clone();
    this.grip = kit.grip;
    this.arm = [this.bone.lower_arm_l!.position.length(), this.bone.hand_l!.position.length()];
    this.bone.hips!.rotation.order = 'YXZ';
  }

  mesh(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const m = new THREE.SkinnedMesh(geometry, material);
    m.bind(this.skeleton, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.8); // wide enough for every pose, so it is never measured
    m.castShadow = true;
    this.root.add(m);
    return m;
  }

  get(name: string) { return this.bone[name]!; }
  /** Where the right hand is in the world. */
  hand(out: THREE.Vector3) { return this.bone.hand_r!.getWorldPosition(out); }

  /** Turns the upper and lower bone so the lower one's end reaches `v`, given in the parent's space. `bend` is 1 for knees and -1 for elbows. */
  private reach(upper: THREE.Bone, lower: THREE.Bone, a: number, b: number, bend: number, out: number) {
    const far = Math.min((a + b) * 0.9995, Math.max(0.12, v.length())), fold = Math.PI - Math.acos(THREE.MathUtils.clamp((a * a + b * b - far * far) / (2 * a * b), -1, 1));
    const lift = Math.acos(THREE.MathUtils.clamp((a * a + far * far - b * b) / (2 * a * far), -1, 1));
    aim.copy(v).normalize();
    // Tilt sideways, then swing about x, so knees and elbows keep bending in the plane of travel.
    upper.quaternion.setFromAxisAngle(X, Math.atan2(-aim.z, -aim.y)).multiply(q.setFromAxisAngle(Z, Math.asin(THREE.MathUtils.clamp(aim.x, -1, 1)))).multiply(q.setFromAxisAngle(Y, out)).multiply(q.setFromAxisAngle(X, -bend * lift));
    lower.quaternion.setFromAxisAngle(X, bend * fold);
  }

  /** `steer` turns the handlebar, `roll` is how far the wheels have rolled in radians, `blink` closes the eyes. */
  pose(p: Pose, riding: boolean, steer: number, roll: number, blink: boolean) {
    const b = this.bone, hips = b.hips!;
    q.setFromAxisAngle(Y, p.turn);
    hips.position.set(p.hipX, p.hipY, p.hipZ).applyQuaternion(q);
    hips.rotation.set(p.hipPitch, p.turn + p.hipYaw, p.hipRoll);
    b.spine!.rotation.set(p.bend * 0.45, p.twist * 0.4, p.tilt * 0.5);
    b.chest!.rotation.set(p.bend * 0.55, p.twist * 0.6, p.tilt * 0.5);
    b.neck!.rotation.set(p.nod * 0.4, p.look * 0.4, p.cock * 0.4);
    b.head!.rotation.set(p.nod * 0.6, p.look * 0.6, p.cock * 0.6);
    b.eyes!.scale.y = blink ? 0.08 : 1;

    const inside = r.copy(hips.quaternion).invert();
    for (const k of SIDES) {
      const m = k === 'l' ? 1 : -1, L = k === 'l', upper = b[`upper_leg_${k}`]!, lower = b[`lower_leg_${k}`]!, pitch = L ? p.pitchL : p.pitchR, c = Math.cos(pitch), n = Math.sin(pitch);
      v.set(L ? p.footLx : p.footRx, (L ? p.footLy : p.footRy) + LEG.down * c + LEG.ahead * n, (L ? p.footLz : p.footRz) + LEG.down * n - LEG.ahead * c).applyQuaternion(q.setFromAxisAngle(Y, p.turn));
      v.sub(hips.position).applyQuaternion(inside).sub(upper.position);
      this.reach(upper, lower, lower.position.length(), b[`foot_${k}`]!.position.length(), 1, 0);
      s.copy(hips.quaternion).multiply(upper.quaternion).multiply(lower.quaternion).invert();
      b[`foot_${k}`]!.quaternion.copy(s).multiply(q.setFromAxisAngle(Y, p.turn)).multiply(q.setFromAxisAngle(X, pitch));

      const arm = b[`upper_arm_${k}`]!, fore = b[`lower_arm_${k}`]!, hand = b[`hand_${k}`]!, lift = L ? p.armLz : p.armRz;
      b[`shoulder_${k}`]!.rotation.z = m * 0.38 * Math.max(0, Math.abs(lift) - 0.9); // the shoulder rises with a high arm
      arm.quaternion.setFromEuler(euler.set(L ? p.armLx : p.armRx, m * (L ? p.armLy : -p.armRy), lift - b[`shoulder_${k}`]!.rotation.z, 'XZY'));
      fore.quaternion.setFromAxisAngle(X, -(L ? p.elbowL : p.elbowR));
      hand.quaternion.identity();
      if (p.grip <= 0) continue;
      const from = [arm.quaternion.clone(), fore.quaternion.clone()] as const;
      // The grip turns with the handlebar; the wrist sits behind and above it.
      v.copy(this.grip).setX(this.grip.x * m).sub(w.copy(b.steer!.position)).applyQuaternion(q.copy(this.steerRest).multiply(s.setFromAxisAngle(Y, steer)).multiply(s.copy(this.steerRest).invert())).add(w);
      v.y += HOLD.up;
      v.z -= HOLD.back;
      s.copy(hips.quaternion).multiply(b.spine!.quaternion).multiply(b.chest!.quaternion).invert();
      v.sub(hips.position).applyQuaternion(inside).sub(b.spine!.position).applyQuaternion(q.copy(b.spine!.quaternion).invert()).sub(b.chest!.position).applyQuaternion(q.copy(b.chest!.quaternion).invert());
      v.sub(b[`shoulder_${k}`]!.position).sub(arm.position);
      this.reach(arm, fore, ...this.arm, -1, -m * HOLD.elbowOut);
      fore.quaternion.multiply(q.setFromAxisAngle(Y, -m * HOLD.roll * 0.45));
      hand.quaternion.setFromAxisAngle(Y, -m * HOLD.roll * 0.55).multiply(q.setFromAxisAngle(X, HOLD.bend));
      if (p.grip < 1) {
        arm.quaternion.slerpQuaternions(from[0], q.copy(arm.quaternion), p.grip);
        fore.quaternion.slerpQuaternions(from[1], q.copy(fore.quaternion), p.grip);
        hand.quaternion.slerp(q.identity(), 1 - p.grip);
      }
    }
    b.scooter!.scale.setScalar(riding ? 1 : 0);
    if (riding) {
      b.stand!.rotation.x = 1.35; // folded back along the chassis
      b.steer!.quaternion.copy(this.steerRest).multiply(q.setFromAxisAngle(Y, steer));
      b.wheel_front!.rotation.x = b.wheel_rear!.rotation.x = roll;
    }
  }
}

/** A pose turned into plain geometry, for things that never move a joint. */
export function freeze(rig: Rig, geometry: THREE.BufferGeometry) {
  rig.root.updateMatrixWorld(true);
  const m = new THREE.SkinnedMesh(geometry.clone(), cloth), at = m.geometry.getAttribute('position'), p = new THREE.Vector3();
  m.bind(rig.skeleton, new THREE.Matrix4());
  for (let i = 0; i < at.count; i++) {
    m.getVertexPosition(i, p);
    at.setXYZ(i, p.x, p.y, p.z);
  }
  m.geometry.deleteAttribute('skinIndex').deleteAttribute('skinWeight').computeVertexNormals();
  return m.geometry;
}
