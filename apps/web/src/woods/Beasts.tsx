import { BEASTS, MOOD, type Beast, smooth, woodsHeight } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { use, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { angleDelta, me } from '../net.ts';
import { fogBehind, setFog, softSpot } from './Air.tsx';
import { addMist, air, picture, swap } from './air.ts';
import { prepare } from '../world/prepare.ts';
import { DEER, FOX, type Pose, pose, stride } from './gait.ts';
import { beasts, dim, place, watcher } from './wild.ts';

/** Built by assets/blender/animals/build.py. */
export const BEASTS_URL = `${import.meta.env.BASE_URL}models/wildlife.glb`;
const { sin, cos, hypot, atan2, exp, min, max, PI } = Math;

/** Coats: the red of the picture darkens or lightens the painted colour and the green turns it into a pale spot. Bark lies from x = 2 up, as in the rest of the woods. */
export function coatMaterial(coat: THREE.Texture, bark: THREE.Texture, flap = false) {
  const m = new THREE.MeshLambertMaterial({ map: coat, vertexColors: true, side: THREE.DoubleSide }), gone = { value: 0 };
  m.customProgramCacheKey = () => `beast-${flap}`;
  m.onBeforeCompile = (shader) => {
    addMist(shader);
    Object.assign(shader.uniforms, { bark: { value: bark }, wind: air.time, gone });
    if (flap) shader.vertexShader = `uniform float wind;\n${swap(shader.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
      float beat = sin( wind * 46.0 + float( gl_InstanceID ) * 1.7 );
      transformed.y += abs( position.x ) * beat * 0.95; transformed.x *= 1.0 - 0.28 * abs( beat );`)}`;
    let f = swap(shader.fragmentShader, '#include <map_fragment>', `
      vec4 coat = texture2D( map, vMapUv );
      vec3 trunk = texture2D( bark, vMapUv ).rgb;
      float isBark = step( 1.5, vMapUv.x );`);
    f = swap(f, '#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix( mix( diffuseColor.rgb * coat.r * 2.0, vec3( 0.72, 0.66, 0.55 ), coat.g ), diffuseColor.rgb * mix( 0.5, 2.6, smoothstep( 0.03, 0.17, dot( trunk, vec3( 0.3, 0.6, 0.1 ) ) ) ), isBark );
      if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) < gone ) discard;`);
    shader.fragmentShader = `uniform sampler2D bark; uniform float gone;\n${f}`;
  };
  return Object.assign(m, { gone });
}

/** A skeleton that is posed in the animal's own axes, whichever way its bones were drawn. */
export class Rigged {
  root = new THREE.Group();
  private bones = new Map<string, { bone: THREE.Object3D; pre: THREE.Quaternion; post: THREE.Quaternion }>();
  constructor(rig: THREE.Object3D, material: THREE.Material) {
    const model = clone(rig);
    this.root.add(model);
    this.root.updateMatrixWorld(true);
    model.traverse((o) => {
      if (o instanceof THREE.Mesh) { o.material = material; o.frustumCulled = false; }
      if (!(o as THREE.Bone).isBone) return;
      const post = o.getWorldQuaternion(new THREE.Quaternion()), pre = o.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.bones.set(o.name.replace(/_\d+$/, ''), { bone: o, pre, post }); // the three animals share bone names, and the loader numbers them
    });
  }
  mesh(name: string) { return this.root.getObjectByName(name) as THREE.Mesh; }
  /** Something stiff that follows a bone, modelled in the same place as the body. */
  wear(bone: string, geometry: THREE.BufferGeometry, material: THREE.Material) {
    const o = this.bones.get(bone)!.bone, m = new THREE.Mesh(geometry, material);
    m.applyMatrix4(o.matrixWorld.clone().invert());
    m.frustumCulled = false;
    o.add(m);
    return m;
  }
  pose(p: Pose) {
    for (const [name, turn] of Object.entries(p)) {
      const b = this.bones.get(name);
      if (b) b.bone.quaternion.copy(b.pre).multiply(q.setFromEuler(e.set(turn[0], turn[1], turn[2], 'YXZ'))).multiply(b.post);
    }
  }
  bone(name: string) { return this.bones.get(name)!.bone; }
  /** Turns one bone, in the animal's own axes. */
  turn(name: string, by: THREE.Quaternion) { const b = this.bones.get(name); if (b) b.bone.quaternion.copy(b.pre).multiply(by).multiply(b.post); }
  /** Moves one bone from where it rests. */
  shift(name: string, by: THREE.Vector3) { const b = this.bones.get(name)!; b.bone.position.copy((b.bone.userData.rest ??= b.bone.position.clone()) as THREE.Vector3).add(v.copy(by).applyQuaternion(b.pre)); }
  /** Where every joint is before anything has been posed. */
  skeleton() { return new Map([...this.bones].map(([name, { bone }]) => [name, { at: bone.getWorldPosition(new THREE.Vector3()), parent: (bone.parent as THREE.Bone).isBone ? bone.parent!.name.replace(/_\d+$/, '') : undefined }])); }
}
const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), o = new THREE.Object3D(), way = new THREE.Vector3();
const near = (k: number, dt: number) => 1 - exp(-k * dt);
/** How far away animals are drawn, and where the simple deer takes over. */
const REACH = 62, SIMPLE = 15, BATS = 13;

type Nodes = Record<string, THREE.Object3D>;
interface Creature { kind: Beast; root: THREE.Object3D; /** Where the eyes shine, in the space of the world. */ eyes: THREE.Vector3[]; move(dt: number, t: number, camera: THREE.Camera): void }

function walker(id: number, kind: 'stag' | 'doe' | 'fox', nodes: Nodes, coat: THREE.Material, dark: THREE.Material): Creature {
  const deer = kind !== 'fox', name = deer ? 'chital' : 'fox', b = deer ? DEER : FOX, rig = new Rigged(nodes[`${name}_rig`]!, coat), size = kind === 'doe' ? 0.9 : 1, seed = id * 2.7;
  rig.wear('head', (nodes[`${name}_eyes`] as THREE.Mesh).geometry, dark);
  if (kind === 'stag') rig.wear('head', (nodes.antlers as THREE.Mesh).geometry, coat);
  rig.root.scale.setScalar(size);
  const eyes = [new THREE.Vector3(), new THREE.Vector3()], s = { phase: seed, pace: 0, graze: 0, look: 0, alarm: 0, yaw: NaN, x: 0, z: 0 };
  // Eye places in the head bone, taken from the model at rest.
  const box = new THREE.Box3().setFromBufferAttribute((nodes[`${name}_eyes`] as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute), rest = new THREE.Matrix4();
  rig.root.updateMatrixWorld(true);
  const skull = rig.bone('head');
  rest.copy(skull.matrixWorld).invert();
  const local = [1, -1].map((k) => new THREE.Vector3(k * (box.max.x - 0.004), (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2 + 0.006).multiplyScalar(size).applyMatrix4(rest));
  return {
    kind, root: rig.root, eyes,
    move(dt, t, camera) {
      const a = beasts.get(id);
      rig.root.visible = !!a && a.mood !== MOOD.away && hypot(a.x - camera.position.x, a.z - camera.position.z) < REACH;
      if (!a || !rig.root.visible) { s.yaw = NaN; return; }
      const { x, y, z } = place(a), went = Number.isNaN(s.yaw) ? 0 : hypot(x - s.x, z - s.z);
      if (Number.isNaN(s.yaw)) s.yaw = a.yaw;
      Object.assign(s, { x, z });
      const speed = dt > 0 ? went / dt : 0, stares = a.mood === MOOD.stare;
      s.pace += ((speed < 0.12 ? 0 : 1 + smooth(3, 6.5, speed)) - s.pace) * near(7, dt);
      // Eyes and head turn first, and the body follows slowly.
      const by = angleDelta(s.yaw, a.yaw), most = dt * (speed > 0.3 ? 7 : 1.1), turn = Math.abs(by) < most ? by : Math.sign(by) * most;
      s.yaw += turn;
      s.look += (max(-1.35, min(1.35, angleDelta(s.yaw, a.yaw))) + (stares ? 0 : 0.3 * sin(t * 0.37 + seed) * (1 - s.graze)) - s.look) * near(5, dt);
      s.alarm += (Number(stares || a.mood === MOOD.run) - s.alarm) * near(9, dt);
      // At rest it eats for a while, then lifts its head to listen.
      const eats = deer && a.mood === MOOD.rest && sin(t * 0.21 + seed) > -0.35;
      s.graze += (Number(eats) - s.graze) * near(eats ? 1.6 : 6, dt);
      s.phase += went / stride(b, s.pace) / size + (Math.abs(turn) / b.hind) * 0.12;
      rig.pose(pose(b, { ...s, t, seed }));
      const long = deer ? 0.4 : 0.14, slope = (woodsHeight(x + sin(s.yaw) * long, z + cos(s.yaw) * long) - woodsHeight(x - sin(s.yaw) * long, z - cos(s.yaw) * long)) / (2 * long);
      // Running, it leaves the ground once a stride.
      rig.root.position.set(x, y + max(0, s.pace - 1) * (deer ? 0.16 : 0.05) * max(0, sin(s.phase * 2 * PI)) - 0.01, z);
      rig.root.rotation.set(-Math.atan(slope), s.yaw, 0, 'YXZ');
      if (deer) { const simple = hypot(x - camera.position.x, z - camera.position.z) > SIMPLE; rig.mesh('chital').visible = !simple; rig.mesh('chital_far').visible = simple; }
      rig.root.updateMatrixWorld(true);
      eyes.forEach((eye, i) => skull.localToWorld(eye.copy(local[i]!)));
    },
  };
}

function owl(id: number, nodes: Nodes, coat: THREE.Material, dark: THREE.Material): Creature {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group(), mesh = (n: string, m = coat) => { const w = new THREE.Mesh((nodes[n] as THREE.Mesh).geometry, m); w.frustumCulled = false; return w; };
  const NECK = 0.36, SHOULDER = [0.05, 0.27] as const, face = [mesh('owl_head'), mesh('owl_eyes', dark)], wings = [mesh('owl_wing_l'), mesh('owl_wing_r')].map((w, i) => { const g = new THREE.Group(), k = i ? -1 : 1; g.position.set(k * SHOULDER[0], SHOULDER[1], 0); w.position.set(-k * SHOULDER[0], -SHOULDER[1], 0); g.add(w); return g; });
  head.position.y = NECK;
  for (const f of face) { f.position.y = -NECK; head.add(f); }
  body.add(mesh('owl'), head, ...wings);
  root.add(body);
  const eyes = [new THREE.Vector3(), new THREE.Vector3()], s = { yaw: 0, look: 0, want: 0, turnAt: 0, fly: 0 };
  return {
    kind: 'owl', root, eyes,
    move(dt, t, camera) {
      const a = beasts.get(id);
      root.visible = !!a && hypot(a.x - camera.position.x, a.z - camera.position.z) < REACH;
      if (!a || !root.visible) return;
      const { x, y, z } = place(a), flies = a.mood === MOOD.run, toMe = angleDelta(a.yaw, atan2(me.x - x, me.z - z));
      s.fly += (Number(flies) - s.fly) * near(6, dt);
      s.yaw += angleDelta(s.yaw, a.yaw) * near(5, dt);
      // An owl cannot move its eyes: it turns its whole head, quickly, and then holds it. When you are close it watches you.
      if (t > s.turnAt || Math.abs(t - s.turnAt) > 20) { s.turnAt = t + 2 + ((id * 7.3 + t * 1.7) % 4); s.want = hypot(me.x - x, me.z - z) < 14 ? toMe : sin(t * 3.1 + id) * 1.9; }
      s.look += ((flies ? 0 : max(-2.6, min(2.6, s.want))) - s.look) * near(9, dt);
      const calls = a.mood === MOOD.call ? max(0, sin(t * 5)) : 0, flap = sin(t * 17) * 0.62;
      root.position.set(x, y + s.fly * sin(t * 17 + 1.4) * 0.03, z);
      root.rotation.y = s.yaw;
      body.rotation.x = s.fly * 1.15 + calls * 0.13;
      head.rotation.set(-s.fly * 1.0 - calls * 0.1, s.look, 0, 'YXZ');
      wings.forEach((w, i) => { w.visible = s.fly > 0.12; w.scale.setScalar(max(0.01, s.fly)); w.rotation.z = (i ? -1 : 1) * flap; });
      root.updateMatrixWorld(true);
      eyes.forEach((eye, i) => head.localToWorld(eye.set((i ? -1 : 1) * 0.036, 0.427 - NECK, 0.094)));
    },
  };
}

/** Two small colonies. A few always flutter about; when they burst out, all of them do. */
function colonies(nodes: Nodes, coat: THREE.Material) {
  const ids = BEASTS.flatMap((k, i) => (k === 'bats' ? [i] : [])), mesh = new THREE.InstancedMesh((nodes.bat as THREE.Mesh).geometry, coat, ids.length * BATS), out = ids.map(() => 0);
  mesh.frustumCulled = false;
  (coat as THREE.MeshLambertMaterial).emissive.set('#363d3b'); // the sky on their wings
  const at = (t: number, n: number, burst: number) => { const w = t * (1.5 + (n % 5) * 0.23) + n * 2.4, r = 2.2 + (n % 4) * 0.7 + burst * 4 + sin(t * 2.1 + n) * 0.8; return v.set(sin(w) * r, 0.5 + sin(t * 1.7 + n * 1.3) * 0.9 - burst * 1.6 * (n % 3 === 0 ? 1 : 0.2), cos(w * (n % 2 ? 1 : -1)) * r); };
  return {
    mesh,
    move(dt: number, t: number, camera: THREE.Camera) {
      let n = 0;
      ids.forEach((id, c) => {
        const a = beasts.get(id);
        if (!a || hypot(a.x - camera.position.x, a.z - camera.position.z) > REACH) return;
        const burst = Number(a.mood === MOOD.call);
        out[c]! += (burst - out[c]!) * near(burst ? 2.5 : 0.5, dt);
        for (let i = 0; i < BATS; i++) {
          const shown = min(1, max(0, out[c]! * (BATS - 4) - (i - 4) + 0.3));
          if (i > 3 && shown <= 0) continue;
          o.position.copy(at(t + 0.05, i + c * 20, out[c]!));
          way.copy(o.position);
          o.position.copy(at(t, i + c * 20, out[c]!));
          o.rotation.set(0, atan2(way.x - o.position.x, way.z - o.position.z), sin(t * 3 + i) * 0.4);
          o.position.add(v.set(a.x, a.y, a.z));
          o.scale.setScalar(2.7 * (i > 3 ? shown : 1)); // Indian fruit bats, 80 cm across
          o.updateMatrix();
          mesh.setMatrixAt(n++, o.matrix);
        }
      });
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Like a dead tree with its arms up as branches, until they are not. It is only ever posed or moved while it is off your screen. */
function theWatcher(nodes: Nodes, coat: THREE.Material & { gone: { value: number } }) {
  const rig = new Rigged(nodes.watcher_rig!, coat), s = { x: 0, z: 0, gone: 1, was: false, seed: 0 }, view = new THREE.Frustum(), m = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 2.4), pale = fogBehind(12, 5.6);
  rig.root.scale.setScalar(1.08);
  return {
    root: rig.root, pale,
    move(dt: number, camera: THREE.Camera) {
      if (watcher.shown) {
        if (!s.was) s.seed = Math.random() * 10;
        view.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        ball.center.set(s.x, woodsHeight(s.x, s.z) + 1.7, s.z);
        if (!s.was || !view.intersectsSphere(ball)) {
          Object.assign(s, { x: watcher.x, z: watcher.z });
          const d = hypot(me.x - s.x, me.z - s.z), reach = 1 - smooth(6, 14, d), n = (k: number) => 0.16 * sin(s.seed * (k + 1.3));
          rig.root.position.set(s.x, woodsHeight(s.x, s.z) - 0.04, s.z);
          rig.root.rotation.y = watcher.yaw;
          // The nearer it stands, the less its branches are branches.
          rig.pose({
            waist: [0.05 + reach * 0.16, n(1), n(2) * 0.4], spine: [reach * 0.22, n(3), 0], chest: [reach * 0.2, 0, n(4) * 0.5], neck: [reach * -0.1, 0, n(5) * 0.6], head: [0.06 + reach * 0.1, 0, n(6) + reach * 0.42],
            arm_a_l: [reach * 0.7, 0, n(7) - reach * 0.3], arm_b_l: [reach * 0.8, 0, n(8)], arm_c_l: [reach * 0.5, n(9), -reach * 0.5], arm_d_l: [reach * 0.45, 0, n(10)], hand_l: [reach * 0.3, 0, 0],
            arm_a_r: [reach * 0.55, 0, n(11) + reach * 0.3], arm_b_r: [reach * 0.9, 0, n(12)], arm_c_r: [reach * 0.6, n(13), reach * 0.5], arm_d_r: [reach * 0.35, 0, n(14)], hand_r: [reach * 0.4, 0, 0],
          });
        }
      }
      s.was = watcher.shown;
      // Gone while you look at it, it sinks into the fog instead of vanishing.
      s.gone = watcher.shown ? max(0, s.gone - dt * 1.4) : min(1, s.gone + dt * 0.9);
      coat.gone.value = s.gone * 1.01;
      rig.root.visible = s.gone < 1;
      setFog(pale, camera, s.x, rig.root.position.y + 2.7, s.z, 1.6, 0.6 * (1 - s.gone));
    },
  };
}

/** The animals of the woods, and what is not an animal. */
export function Beasts() {
  const { nodes } = useGLTF(BEASTS_URL, false, false), coat = use(picture('wildlife', false)), bark = use(picture('bark'));
  const all = useMemo(() => {
    const group = new THREE.Group(), fur = coatMaterial(coat, bark), dark = new THREE.MeshLambertMaterial({ color: '#0a0706' });
    dark.onBeforeCompile = addMist;
    const creatures = BEASTS.flatMap((kind, id) => (kind === 'bats' ? [] : [kind === 'owl' ? owl(id, nodes, fur, dark) : walker(id, kind, nodes, fur, dark)]));
    const bats = colonies(nodes, coatMaterial(coat, bark, true)), old = theWatcher(nodes, coatMaterial(coat, bark));
    // Eyes throw the light of your lantern back, which is often all you see of a fox.
    const shine = new THREE.BufferGeometry(), n = creatures.length * 2;
    shine.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    shine.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
    const eyes = new THREE.Points(shine, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { spot: { value: softSpot() } },
      vertexShader: 'attribute float glow; varying float vGlow;\nvoid main() { vec4 mv = viewMatrix * vec4( position, 1.0 ); mv.z += 0.03; vGlow = glow; gl_PointSize = clamp( 95.0 / max( 0.5, - mv.z ), 6.5, 26.0 ); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D spot; varying float vGlow;\nvoid main() { float a = texture2D( spot, gl_PointCoord ).a; gl_FragColor = vec4( vec3( 0.75, 1.0, 0.55 ) * a * 2.2, a * vGlow ); }',
    }));
    eyes.frustumCulled = false;
    eyes.renderOrder = 8;
    group.add(...creatures.map((c) => c.root), bats.mesh, old.root, old.pale, eyes);
    return { group, creatures, bats, old, shine };
  }, [nodes, coat, bark]);
  const { gl, camera, scene } = useThree();
  useEffect(() => { prepare(gl, all.group, camera, scene); return () => all.shine.dispose(); }, [all, gl, camera, scene]);
  useFrame(({ camera, clock }, dtRaw) => {
    const dt = min(dtRaw, 0.1), t = clock.elapsedTime, at = all.shine.getAttribute('position') as THREE.BufferAttribute, glow = all.shine.getAttribute('glow') as THREE.BufferAttribute;
    all.creatures.forEach((c, i) => {
      c.move(dt, t, camera);
      c.eyes.forEach((eye, k) => {
        const d = eye.distanceTo(camera.position), mine = hypot(eye.x - me.x, eye.z - me.z), side = k ? -1 : 1, yaw = c.root.rotation.y;
        // Seen only by whoever holds the light, within its reach, and not while the animal blinks or turns away.
        const seen = c.root.visible && me.lantern && Math.sin(t * 0.9 + i * 2) > -0.97 ? (1 - smooth(16, 34, mine)) * smooth(5, 11, d) * smooth(-0.35, 0.3, cos(atan2(camera.position.x - eye.x, camera.position.z - eye.z) - yaw - side * 0.5)) : 0;
        at.setXYZ(i * 2 + k, eye.x, eye.y, eye.z);
        glow.setX(i * 2 + k, seen * dim() * air.night.value);
      });
    });
    at.needsUpdate = glow.needsUpdate = true;
    all.bats.move(dt, t, camera);
    all.old.move(dt, camera);
  }, -0.3);
  return <primitive object={all.group} />;
}
