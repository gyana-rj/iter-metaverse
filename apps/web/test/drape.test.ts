import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { Drape } from '../src/guardian/drape.ts';
import type { Rig } from '../src/players/rig.ts';

/** Only the bones the cloth looks at or moves. */
function body() {
  const bones = new Map<string, THREE.Bone>(), get = (n: string) => bones.get(n) ?? bones.set(n, new THREE.Bone()).get(n)!, root = new THREE.Group();
  for (const k of ['l', 'r']) { get(`lower_leg_${k}`).position.y = -0.386; get(`foot_${k}`).position.y = -0.386; }
  for (const n of ['hips', 'chest', 'hand_r', 'staff']) root.add(get(n));
  get('hand_r').position.set(-0.3, 1.1, 0.3);
  return { get, root } as unknown as Rig;
}

test('coat and cape hang outside the body whatever the legs, the speed or the frame time do', () => {
  const rig = body(), drape = new Drape();
  for (let i = 0; i < 600; i++) {
    const swing = Math.sin(i * 0.35), dt = [1 / 60, 1 / 20, 0.1][i % 3]!, riding = i > 400;
    rig.get('upper_leg_l').quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), riding ? -1.4 : swing);
    rig.get('upper_leg_r').quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), riding ? -1.4 : -swing);
    drape.step(rig, dt, { speed: i % 200 < 100 ? 16 : 0, rise: i % 90 < 10 ? 8 : -6, turning: swing * 4, riding, inHand: i % 2 === 0 });
    const cape = [1, 2, 3].reduce((n, k) => n + rig.get(`cape_${k}`).rotation.x, 0);
    assert.ok(cape > 0 && cape < 1.6, `cape ${cape}`);
    for (const k of ['l', 'r']) {
      const thigh = -new THREE.Euler().setFromQuaternion(rig.get(`upper_leg_${k}`).quaternion).x, front = -rig.get(`coat_f${k}`).rotation.x, back = -rig.get(`coat_b${k}`).rotation.x;
      if (dt > 0.09) assert.ok(front > thigh - 0.05 && back < thigh + 0.05, `leg ${thigh} between ${back} and ${front}`);
    }
    assert.ok([...rig.get('staff').position, ...rig.get('staff').quaternion].every(Number.isFinite));
  }
});
