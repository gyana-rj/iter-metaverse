import { CHECK_MS, NOT_REAL } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { me, remotes } from '../net.ts';
import { get } from '../store.ts';
import { canvasTexture } from '../world/labels.ts';
import { guardFor, guardHands } from './state.ts';

const MOST = 24, KINDS = ['college', 'visitor'] as const, COLOURS = { college: '#1a55a8', visitor: '#b4691f' };
/** Bigger than a real card, so it can be seen in a hand. */
const W = 0.2, H = 0.13;
const o = new THREE.Object3D();

function face(kind: (typeof KINDS)[number]) {
  return canvasTexture(256, 166, (c) => {
    c.fillStyle = '#fbfaf5';
    c.fillRect(0, 0, 256, 166);
    c.fillStyle = COLOURS[kind];
    c.fillRect(0, 0, 256, 42);
    c.fillStyle = '#fff';
    c.font = '700 24px sans-serif';
    c.fillText(kind === 'college' ? 'ITER student' : 'Visitor pass', 12, 30);
    c.fillStyle = '#b9c2cf';
    c.fillRect(12, 54, 62, 76);
    c.fillStyle = '#8b97a8';
    c.beginPath();
    c.arc(43, 82, 16, 0, 7);
    c.arc(43, 134, 28, Math.PI, 0);
    c.fill();
    for (const [y, w] of [[60, 130], [80, 100], [100, 116]] as const) { c.fillStyle = '#5b6472'; c.fillRect(90, y, w, 9); }
    c.fillStyle = '#8c2318';
    c.font = '600 17px sans-serif';
    c.fillText(NOT_REAL, 12, 154);
  });
}

/** Cards in people's hands: one draw for each kind, and none while nobody holds one. While a guard checks a card it is in the guard's hand. */
export function Cards() {
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const parts = useMemo(() => ({ g: new THREE.PlaneGeometry(W, H), m: KINDS.map((k) => new THREE.MeshStandardMaterial({ map: face(k), roughness: 0.5, side: THREE.DoubleSide })) }), []);
  useEffect(() => () => { parts.g.dispose(); parts.m.forEach((m) => { m.map!.dispose(); m.dispose(); }); }, [parts]);
  useFrame(() => {
    const n = [0, 0], now = performance.now(), { myId } = get();
    for (const [id, b] of [[myId, me] as const, ...remotes]) {
      if (!b.card || b.card.to < now || b.y < -50) continue;
      const i = KINDS.indexOf(b.card.pass.card), k = (now - b.card.from) / CHECK_MS, theirs = b.card.check && k > 0.2 && k < 0.85 ? guardHands[guardFor(id)] : undefined, at = theirs ?? b.hand;
      if (!at || n[i]! >= MOST) continue;
      o.position.copy(at);
      o.position.y += 0.07;
      // Towards whoever should read it.
      if (theirs) o.rotation.set(-0.7, 0, 0);
      else { o.position.x += Math.sin(b.yaw) * 0.05; o.position.z += Math.cos(b.yaw) * 0.05; o.rotation.set(0, b.yaw, 0); }
      o.updateMatrix();
      refs.current[i]!.setMatrixAt(n[i]!++, o.matrix);
    }
    refs.current.forEach((m, i) => { if (m) { m.count = n[i]!; m.visible = n[i]! > 0; m.instanceMatrix.needsUpdate = true; } });
  });
  return KINDS.map((k, i) => <instancedMesh key={k} ref={(m) => { refs.current[i] = m; }} args={[parts.g, parts.m[i]!, MOST]} frustumCulled={false} visible={false} />);
}
