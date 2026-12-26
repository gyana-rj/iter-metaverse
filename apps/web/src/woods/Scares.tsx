import { HUT, LAMPS, TREES, canLurk, inHall, smooth, woodsHeight } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { use, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { me, remotes } from '../net.ts';
import { useStore } from '../store.ts';
import { fogBehind, setFog } from './Air.tsx';
import { BEASTS_URL, coatMaterial } from './Beasts.tsx';
import { URL, loadSheets } from './Flora.tsx';
import { picture } from './air.ts';
import { prepare } from '../world/prepare.ts';
import { woodsMaterial } from './leaves.ts';
import { events, since } from './wild.ts';

const { sin, cos, hypot, atan2, min, PI } = Math;
const BIRDS = 18, o = new THREE.Object3D(), view = new THREE.Frustum(), m = new THREE.Matrix4(), box = new THREE.Box3();
/** 0, up to 1, and back to 0. */
const swell = (t: number, up: number, hold: number, down: number) => smooth(0, up, t) * (1 - smooth(hold, hold + down, t));

function drawn(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  draw(el.getContext('2d')!);
  return new THREE.CanvasTexture(el);
}
/** The mark of a hand on dusty glass: palm and five fingers, the pads pressed hardest. */
const handPicture = () => drawn(128, 128, (c) => {
  c.fillStyle = 'rgba(205,218,212,0.8)';
  c.filter = 'blur(1.5px)';
  const pad = (x: number, y: number, rx: number, ry: number, turn: number) => { c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, 7); c.fill(); };
  pad(64, 88, 21, 19, 0);
  for (const [x, y, turn, long] of [[24, 74, -0.9, 13], [42, 44, -0.22, 19], [61, 35, -0.03, 21], [79, 41, 0.14, 19], [95, 56, 0.34, 15]] as const) { pad(x, y, 6, long, turn); pad(x + sin(turn) * long * 0.8, y - cos(turn) * long * 0.8, 6.5, 7, 0); }
});
/** Someone's shadow, feet at the bottom. */
const shadowPicture = () => drawn(128, 256, (c) => {
  c.filter = 'blur(5px)';
  c.lineCap = 'round';
  c.beginPath(); c.arc(64, 34, 15, 0, 7); c.fill();
  const limb = (w: number, ...p: number[]) => { c.lineWidth = w; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i]!, p[i + 1]!); c.stroke(); };
  limb(40, 64, 76, 64, 128);
  limb(13, 46, 72, 39, 116, 38, 172);
  limb(13, 82, 72, 89, 116, 90, 176);
  limb(16, 56, 134, 52, 240);
  limb(16, 72, 134, 77, 240);
});

/** Everything that happens before your eyes, apart from animals, the Watcher and the lamps. */
export function Scares() {
  const woods = useGLTF(URL, false, false).nodes, wild = useGLTF(BEASTS_URL, false, false).nodes, sheets = use(loadSheets()), coat = use(picture('wildlife', false)), high = useStore((s) => s.quality === 'high');
  const all = useMemo(() => {
    const group = new THREE.Group(), add = <T extends THREE.Mesh>(x: T) => { x.frustumCulled = false; x.visible = false; group.add(x); return x; };
    const flat = (map: THREE.Texture, color: string) => new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, opacity: 0 });
    // shortcut: the birds are the bat model drawn longer, seen for four seconds in the dark; model a bird if they are ever seen by day.
    const birds = add(new THREE.InstancedMesh((wild.bat as THREE.Mesh).geometry, coatMaterial(coat, sheets.bark, true), BIRDS));
    (birds.material as THREE.MeshLambertMaterial).emissive.set('#363d3b'); // a little of the sky on their wings, or nobody would see them
    const tree = add(new THREE.InstancedMesh((woods.pine as THREE.Mesh).geometry, woodsMaterial(sheets, { cracks: true, sway: true }, { value: new THREE.Vector4(-2, -1, 400, 401) }), 1));
    const passer = add(new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.7), flat(shadowPicture(), '#000000')));
    const pale = fogBehind(13, 5.4);
    group.add(pale);
    const hands = handPicture(), prints = ([[-0.24, 0.2, -0.12, 1], [0.2, 0.13, 0.16, -1], [-0.13, -0.2, 0.3, 1]] as const).map(([x, y, turn, side]) => {
      const p = add(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), flat(hands, '#8a9993')));
      p.position.set(HUT.x + 1.2 + x, woodsHeight(HUT.x, HUT.z) + 1.45 + y, HUT.z + 1.9);
      p.rotation.z = turn;
      p.scale.x = side;
      p.material.side = THREE.DoubleSide;
      return p;
    });
    const shadow = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 3, 8), flat(shadowPicture(), '#000000')));
    return { group, birds, tree, passer, pale, prints, shadow };
  }, [woods, wild, sheets, coat]);
  const { gl, camera, scene } = useThree();
  useEffect(() => void prepare(gl, all.group, camera, scene), [all, gl, camera, scene]);
  const state = useMemo(() => ({ birdsAt: 0, top: new THREE.Vector3(), to: new THREE.Vector3(), passAt: 0, from: new THREE.Vector3(), way: 0, treeAt: 0, planted: false, shadowAt: 0, side: 1 }), []);

  useFrame(({ camera }) => {
    const { birds, tree, passer, pale, prints, shadow } = all, s = state;

    // Birds burst out of the crown nearest to where the server heard them.
    const b = events.get('birds'), bt = since('birds');
    birds.visible = !!b && bt < 5;
    if (b && birds.visible) {
      if (s.birdsAt !== b.at) {
        const near = TREES.reduce((p, q) => (hypot(q.x - b.x, q.z - b.z) < hypot(p.x - b.x, p.z - b.z) ? q : p));
        s.birdsAt = b.at;
        s.top.set(near.x, woodsHeight(near.x, near.z) + 4.4, near.z);
        s.to.set(me.x, 0, me.z);
      }
      for (let i = 0; i < BIRDS; i++) {
        // Most of them come your way, over your head and through the light of your lantern.
        const t = Math.max(0, bt - (i % 6) * 0.12), w = atan2(s.to.x - s.top.x, s.to.z - s.top.z) + ((i * 7) % BIRDS / BIRDS - 0.5) * (i % 4 ? 0.7 : 4), out = 0.6 + t * (6.5 + (i % 5) * 0.9);
        o.position.set(s.top.x + sin(w) * out + sin(i * 9) * 1.2, s.top.y - 1.7 * smooth(0.2, 1.8, t) + 2.6 * smooth(2.4, 4.4, t) + sin(t * 5 + i) * 0.25 + (i % 3) * 0.5, s.top.z + cos(w) * out + cos(i * 9) * 1.2);
        o.rotation.set(0, w, sin(t * 4 + i) * 0.25, 'YXZ');
        o.scale.set(2.1, 2.1, 3.4).multiplyScalar(1 - smooth(3.6, 5, bt));
        o.updateMatrix();
        birds.setMatrixAt(i, o.matrix);
      }
      birds.instanceMatrix.needsUpdate = true;
    }

    // Something tall goes by in front of you while your lantern sinks.
    const d = events.get('dim'), dt = since('dim');
    passer.visible = !!d && dt < 4.6;
    pale.visible = false;
    if (d && passer.visible) {
      if (s.passAt !== d.at) { s.passAt = d.at; s.way = me.camYaw + PI; s.from.set(me.x + sin(s.way) * 9, 0, me.z + cos(s.way) * 9); s.side = Math.random() < 0.5 ? -1 : 1; }
      const k = ((dt - 0.6) / 3.6 - 0.5) * 17 * s.side, x = s.from.x + cos(s.way) * k, z = s.from.z - sin(s.way) * k;
      passer.position.set(x, woodsHeight(x, z) + 1.55 + sin(dt * 3.4) * 0.07, z);
      passer.rotation.y = atan2(camera.position.x - x, camera.position.z - z);
      passer.material.opacity = 0.96 * swell(dt - 0.6, 0.9, 2.8, 0.9);
      setFog(pale, camera, s.from.x, woodsHeight(s.from.x, s.from.z) + 2.6, s.from.z, 2.5, 0.55 * swell(dt, 1.2, 3.2, 1.4));
    }

    // One more tree in Pine Hall. It is put there and taken away only while it is off your screen.
    const e = events.get('tree'), et = since('tree');
    if (e && (s.planted || (s.treeAt !== e.at && et < 60))) {
      view.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const seen = (x: number, z: number) => { const y = woodsHeight(x, z); box.min.set(x - 4, y, z - 4); box.max.set(x + 4, y + 21, z + 4); return view.intersectsBox(box); };
      if (s.planted) { if (et > 45 && !seen(tree.position.x, tree.position.z)) s.planted = tree.visible = false; }
      else for (let i = 0; i < 12; i++) {
        const w = Math.random() * 2 * PI, r = 5.5 + Math.random() * 4.5, x = me.x + sin(w) * r, z = me.z + cos(w) * r;
        if (!inHall(x, z) || !canLurk(x, z) || seen(x, z) || TREES.some((q) => hypot(q.x - x, q.z - z) < 1.8) || LAMPS.some((q) => hypot(q.x - x, q.z - z) < 3) || [...remotes.values()].some((q) => hypot(q.x - x, q.z - z) < 3)) continue;
        tree.position.set(x, 0, z); // only to remember it: the matrix below is what is drawn
        tree.matrixAutoUpdate = false;
        o.position.set(x, woodsHeight(x, z) - 0.1, z); o.rotation.set(0, w * 3, 0); o.scale.setScalar(0.9);
        o.updateMatrix();
        tree.setMatrixAt(0, o.matrix);
        tree.instanceMatrix.needsUpdate = true;
        s.treeAt = e.at;
        s.planted = tree.visible = true;
        break;
      }
    }

    // Three hands on the window of the hut, one after another, with the knocks in sound.ts.
    const pt = since('prints');
    prints.forEach((p, i) => { const on = swell(pt - [0, 0.7, 1.9][i]!, 0.12, 50, 12); p.visible = on > 0; p.material.opacity = 0.62 * on; });

    // A shadow that nobody throws lies on the ground beside you, then slides away.
    const h = events.get('shadow'), ht = since('shadow');
    shadow.visible = high && !!h && ht < 7.5;
    if (h && shadow.visible) {
      if (s.shadowAt !== h.at) { s.shadowAt = h.at; s.side = Math.random() < 0.5 ? -1 : 1; }
      const way = me.camYaw + PI + s.side * (0.36 + 1.1 * smooth(4, 7, ht)), start = 1.3 + 5 * smooth(4, 7.5, ht), p = shadow.geometry.getAttribute('position') as THREE.BufferAttribute, uv = shadow.geometry.getAttribute('uv');
      for (let i = 0; i < p.count; i++) {
        const far = start + uv.getY(i) * 3, off = (uv.getX(i) - 0.5) * 1.35, x = me.x + sin(way) * far + cos(way) * off, z = me.z + cos(way) * far - sin(way) * off;
        p.setXYZ(i, x, woodsHeight(x, z) + 0.05, z); // follows the ground
      }
      p.needsUpdate = true;
      shadow.material.side = THREE.DoubleSide;
      shadow.material.opacity = 0.9 * swell(ht, 1.2, 5.6, min(1.9, 7.5 - 5.6));
    }
  }, -0.2);
  return <primitive object={all.group} />;
}
