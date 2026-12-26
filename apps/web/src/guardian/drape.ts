import * as THREE from 'three';
import type { Rig } from '../players/rig.ts';

const { max, min, sin, atan2, exp } = Math;
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), e = new THREE.Euler();
const GRIP = 1.05, PALM = 0.075, /** From the grip up to the lantern. */ LAMP = 0.88;
/** On the back: under the cape, leaning over the right shoulder. */
const SLUNG = { at: new THREE.Vector3(0.02, 0.10, -0.150), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0, 0.55)) };

export interface Moves { speed: number; /** Metres a second upwards. */ rise: number; /** Radians a second. */ turning: number; riding: boolean; /** The staff is in the right hand. */ inHand: boolean }

/** Moves cape, coat and staff after the body has been posed. Angles are outward from the body, so cloth can hang or fly but never go in. */
export class Drape {
  private cape = 0; private pace = 0; private sway = 0; private t = 0; /** The staff is pushed up its strap on a scooter, clear of the seat. */ private up = 0;
  private coat = { fl: 0, fr: 0, bl: 0, br: 0 };

  /** How far forward of straight down a leg points from the hip, at the knee and at the ankle, as the hips see it. */
  private leg(rig: Rig, k: 'l' | 'r') {
    const upper = rig.get(`upper_leg_${k}`), lower = rig.get(`lower_leg_${k}`), foot = rig.get(`foot_${k}`);
    v.copy(lower.position).applyQuaternion(upper.quaternion);
    const knee = atan2(v.z, -v.y);
    w.copy(foot.position).applyQuaternion(lower.quaternion).applyQuaternion(upper.quaternion).add(v);
    return { knee, ankle: atan2(w.z, -w.y) };
  }

  step(rig: Rig, dt: number, m: Moves) {
    this.t += dt;
    const flat = min(17, m.speed), lean = rig.get('hips').rotation.x, wave = sin(this.t * (3 + flat * 0.7)) * (0.012 + 0.006 * flat);
    // The cape: a weight on a spring, pulled back by speed and lifted by a fall.
    const least = m.inHand ? 0.03 : 0.13, pull = max(least, min(1.05, 0.055 * flat + max(0, -m.rise) * 0.09 - max(0, m.rise) * 0.02 + wave + max(0, lean) * 0.3));
    for (let left = min(dt, 0.1); left > 0; left -= 0.02) { const d = min(left, 0.02); this.pace += ((pull - this.cape) * 70 - this.pace * 11) * d; this.cape += this.pace * d; }
    if (this.cape < least) { this.cape = least; this.pace = max(0, this.pace); }
    this.sway += (max(-0.22, min(0.22, m.turning * 0.06)) - this.sway) * (1 - exp(-6 * dt));
    [0.42, 0.34, 0.24].forEach((share, i) => rig.get(`cape_${i + 1}`).rotation.set(this.cape * share + (i ? wave * 0.5 : 0), 0, this.sway * share));
    // The coat: each panel is pushed out by its own leg at once and falls back slowly.
    for (const k of ['l', 'r'] as const) {
      const { knee, ankle } = this.leg(rig, k), out = max(0, -m.rise) * 0.05;
      for (const [name, want] of [[`f${k}`, max(lean, knee) + out + 0.02], [`b${k}`, -min(lean, knee, ankle, m.riding ? -0.62 : 9) + 0.012 * flat + out]] as const) {
        const was = this.coat[name];
        this.coat[name] = was + (want - was) * (1 - exp(-(want > was ? 45 : 9) * dt));
      }
      rig.get(`coat_f${k}`).rotation.x = -this.coat[`f${k}`];
      rig.get(`coat_b${k}`).rotation.x = this.coat[`b${k}`];
    }
    this.up += (Number(m.riding) * 0.36 - this.up) * (1 - exp(-6 * dt));
    this.hold(rig, m.inHand);
  }

  private hold(rig: Rig, inHand: boolean) {
    const staff = rig.get('staff');
    rig.root.updateMatrixWorld(true);
    if (!inHand) {
      const chest = rig.get('chest');
      staff.position.set(0, this.up, 0).applyQuaternion(SLUNG.turn).add(SLUNG.at).applyMatrix4(chest.matrixWorld);
      rig.root.worldToLocal(staff.position);
      staff.quaternion.copy(rig.root.getWorldQuaternion(turn).invert()).multiply(chest.getWorldQuaternion(q)).multiply(SLUNG.turn);
      return;
    }
    // Upright in the palm, its foot on the ground unless the hand is higher.
    staff.position.set(0, -PALM, 0.02);
    rig.root.worldToLocal(rig.get('hand_r').localToWorld(staff.position));
    staff.position.y = max(GRIP, staff.position.y);
    staff.quaternion.setFromEuler(e.set(0.05 + 0.1 * (staff.position.y - GRIP), 0, 0.03));
  }
  /** Where the lantern hangs, in the world. */
  lamp(rig: Rig, out: THREE.Vector3) { rig.get('staff').updateMatrixWorld(true); return rig.get('staff').localToWorld(out.set(0, LAMP, 0)); }
}

/** Both sides are seen: the lining of the coat and the inside of the hood. */
export const wool = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
export const glow = { value: 0.2 };
/** Gold that shines a little by itself; the palest of it, the lantern's glass, the most. */
export const gilt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.45, side: THREE.DoubleSide });
gilt.customProgramCacheKey = () => 'gilt';
gilt.onBeforeCompile = (shader) => {
  shader.uniforms.glow = glow;
  shader.fragmentShader = `uniform float glow;\n${shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * glow * ( 0.6 + 2.6 * vColor.b );')}`;
};
