import { CAMP, GUITAR_REST, donenessOf, type CampThing } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { type Body, me, remotes } from '../net.ts';
import { steam } from './fire.ts';
import { cooked } from './state.ts';

const MOST = { log: 60, stick: 12, marshmallow: 12, cup: 12, guitar: 1, torch: 1, brand: 12 };
type Shape = keyof typeof MOST;
const NAMES = Object.keys(MOST) as Shape[];
const o = new THREE.Object3D(), at = new THREE.Vector3(), tip = new THREE.Vector3(), tint = new THREE.Color(), tilt = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
const RAW = new THREE.Color('#f6efe2'), GOLD = new THREE.Color('#d98a35'), BLACK = new THREE.Color('#1c120b');
const stickLong = 1.75;

/** The hand as last drawn, or a guess in front of the right side until there is one. */
function hand(b: Body) {
  if (b.hand && Math.hypot(b.hand.x - b.x, b.hand.z - b.z) < 1.2) return at.copy(b.hand);
  const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
  return at.set(b.x - c * 0.2 + s * 0.35, b.y + 0.8, b.z + s * 0.2 + c * 0.35);
}

/** Everything people hold at the camp, one draw for each kind, and nothing at all for kinds that nobody holds. */
export function Things({ shape, material }: { shape: (name: string) => THREE.BufferGeometry; material: THREE.Material }) {
  const refs = useRef({} as Record<Shape, THREE.InstancedMesh>), mist = useMemo(() => steam(MOST.cup), []);
  const browned = useMemo(() => new THREE.MeshLambertMaterial(), []);
  useEffect(() => () => { mist.g.dispose(); mist.m.dispose(); browned.dispose(); }, [mist, browned]);
  useFrame(() => {
    const n = Object.fromEntries(NAMES.map((k) => [k, 0])) as Record<Shape, number>, now = performance.now();
    const put = (k: Shape) => { if (n[k] >= MOST[k]) return; o.updateMatrix(); refs.current[k].setMatrixAt(n[k]++, o.matrix); };
    const hold: Record<CampThing, (b: Body, s: number, c: number) => void> = {
      // Across both arms, in front of the chest.
      log: (b, s, c) => { o.position.set(b.x + s * 0.36, b.y + 1.06, b.z + c * 0.36); o.rotation.set(0, b.yaw, 0.06); put('log'); },
      stick: (b) => {
        const over = !!b.item?.over;
        o.position.copy(hand(b));
        o.rotation.set(over ? 0.02 : -0.55, b.yaw - (over ? 0.08 : 0), 0, 'YXZ');
        o.scale.set(1, 1, stickLong);
        put('stick');
        tip.set(0, 0, 0.93 * stickLong).applyQuaternion(o.quaternion).add(o.position);
        const ms = cooked(b, now), k = ms / 7000;
        tint.copy(RAW).lerp(GOLD, Math.min(1, k * k));
        if (donenessOf(ms) === 2) tint.lerp(BLACK, Math.min(1, (ms - 10_500) / 1500 + 0.45));
        o.position.copy(tip);
        o.scale.setScalar(1.5);
        refs.current.marshmallow.setColorAt(n.marshmallow, tint);
        put('marshmallow');
      },
      cup: (b, s, c) => {
        o.position.copy(hand(b)).add(tip.set(s * 0.045, -0.02, c * 0.045));
        const sip = b.deed?.what === 'sip' ? Math.sin(Math.min(1, (now - b.deed.at) / 1700) * Math.PI) : 0;
        o.rotation.set(-0.9 * sip, b.yaw, 0, 'YXZ');
        mist.cups.setXYZW(n.cup * 3, o.position.x, o.position.y + 0.08, o.position.z, (b.seat ?? 0) * 0.37);
        for (const k of [1, 2]) mist.cups.copyAt(n.cup * 3 + k, mist.cups, n.cup * 3);
        put('cup');
      },
      // On the right knee, its neck up to the left hand.
      guitar: (b, s, c) => { o.position.set(b.x + s * 0.27 - c * 0.07, b.y + 0.76, b.z + c * 0.27 + s * 0.07); o.rotation.set(0, b.yaw + 0.12, 0); o.quaternion.multiply(tilt.setFromAxisAngle(tip.set(0, 0, 1), -1.2)); put('guitar'); },
      torch: (b) => { o.position.copy(hand(b)); o.rotation.set(0, b.yaw, 0); o.quaternion.multiply(tilt.setFromAxisAngle(X, -1.35)); put('torch'); },
      brand: (b) => { o.position.copy(hand(b)); o.rotation.set(-1.2, b.yaw, 0, 'YXZ'); o.scale.set(3.4, 3.4, 0.62); put('brand'); },
    };
    for (const b of [me, ...remotes.values()]) {
      if (!b.held || b.y < -50) continue;
      o.scale.setScalar(1);
      hold[b.held](b, Math.sin(b.yaw), Math.cos(b.yaw));
    }
    if (!n.guitar) { // leaning on the bench
      o.position.set(GUITAR_REST.x, CAMP.y + 0.37, GUITAR_REST.z);
      o.rotation.set(0, Math.PI - 0.35, -0.2);
      o.scale.setScalar(1);
      put('guitar');
    }
    for (const k of NAMES) {
      const m = refs.current[k];
      m.count = n[k];
      m.visible = n[k] > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    mist.g.instanceCount = n.cup * 3;
    mist.cups.needsUpdate = true;
  });
  return (
    <>
      {NAMES.map((k) => <instancedMesh key={k} ref={(m) => { if (m) refs.current[k] = m; }} args={[shape(k === 'log' ? 'fire_log' : k === 'brand' ? 'stick' : k), k === 'marshmallow' ? browned : material, MOST[k]]} frustumCulled={false} />)}
      <mesh geometry={mist.g} material={mist.m} frustumCulled={false} renderOrder={9} />
    </>
  );
}
