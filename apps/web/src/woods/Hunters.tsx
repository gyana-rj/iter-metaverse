import { BRIDGE, HUNTERS, LEAP, LEAPS, woodsHeight, type HunterMove } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { use, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { angleDelta } from '../net.ts';
import { fogBehind, setFog, softSpot } from './Air.tsx';
import { Rigged } from './Beasts.tsx';
import { addMist, picture, swap } from './air.ts';
import { prepare } from '../world/prepare.ts';
import { type AnyMove, type Hunter, movesOf, stance } from './prowl.ts';
import { ground, play } from './sound.ts';
import { hunter, still } from './wild.ts';

/** Built by assets/blender/animals/build.py -- hunters. */
const HUNTERS_URL = `${import.meta.env.BASE_URL}models/hunters.glb`;
const { sin, cos, hypot, exp, min, max, abs } = Math;
/** Where the simple model takes over, and how far they are drawn. */
const SIMPLE = 16, REACH = 75;

/** Fur: strips of hair lie from u = 10 up and are cut out by the blue of the picture. */
function furMaterial(coat: THREE.Texture) {
  const m = new THREE.MeshLambertMaterial({ map: coat, vertexColors: true, side: THREE.DoubleSide }), gone = { value: 0 };
  m.customProgramCacheKey = () => 'fur';
  m.onBeforeCompile = (shader) => {
    addMist(shader);
    shader.uniforms.gone = gone;
    let f = swap(shader.fragmentShader, '#include <map_fragment>', `
      vec4 coat = texture2D( map, vMapUv );
      if ( vMapUv.x > 9.5 && coat.b < 0.38 ) discard;
      if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) < gone ) discard;`);
    f = swap(f, '#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= coat.r * 2.0;');
    // Both sides of a strip take the light of the skin they grow from.
    f = swap(f, '#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;');
    shader.fragmentShader = `uniform float gone;\n${f}`;
  };
  return Object.assign(m, { gone });
}
const floor = (x: number, z: number) => (abs(x - BRIDGE.x) < 1.1 && abs(z - BRIDGE.z) < BRIDGE.len / 2 ? BRIDGE.deck : woodsHeight(x, z));

/** One of the two, posed from what the server last said. */
function creature(kind: Hunter, nodes: Record<string, THREE.Object3D>, fur: THREE.Material, dark: THREE.Material) {
  const rig = new Rigged(nodes[`${kind}_rig`]!, fur), bones = rig.skeleton(), eyes = [new THREE.Vector3(), new THREE.Vector3()], eyeMesh = nodes[`${kind}_eyes`] as THREE.Mesh;
  rig.wear('head', eyeMesh.geometry, dark);
  const box = new THREE.Box3().setFromBufferAttribute(eyeMesh.geometry.getAttribute('position') as THREE.BufferAttribute), skull = rig.bone('head'), rest = skull.matrixWorld.clone().invert();
  const local = [1, -1].map((k) => new THREE.Vector3(k * (box.max.x - 0.006), (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2 + 0.014).applyMatrix4(rest));
  const shown = new Map<string, THREE.Quaternion>(), s = { move: 'idle' as HunterMove, moveAt: -1, t: 0, x: 0, z: 0, yaw: 0, offX: 0, offZ: 0, offYaw: 0, wasX: 0, wasZ: 0, hips: new THREE.Vector3(), here: false, down: [] as string[], drop: 0 };
  return {
    kind, rig, eyes,
    /** Off stage: the next time it is seen it starts afresh. */
    rest() { rig.root.visible = false; s.here = false; },
    move(dt: number, now: number, camera: THREE.Camera) {
      const moves = movesOf(kind), name = (moves[hunter.move as AnyMove] ? hunter.move : 'idle') as AnyMove, m = moves[name]!, leaps = LEAPS.includes(hunter.move), k = min(1, (now - hunter.at) / 260);
      // Where the server has it now, drawn a little late so that there is always a place ahead to move to.
      const x = leaps ? hunter.x : hunter.was.x + (hunter.x - hunter.was.x) * k, z = leaps ? hunter.z : hunter.was.z + (hunter.z - hunter.was.z) * k;
      const fresh = s.move !== hunter.move || abs(s.moveAt - hunter.moveAt) > 700;
      if (fresh) { Object.assign(s, { move: hunter.move, moveAt: hunter.moveAt, t: 0 }); }
      const went = s.here ? hypot(x - s.wasX, z - s.wasZ) : 0;
      Object.assign(s, { wasX: x, wasZ: z });
      // What walks is as far through its stride as it has gone; everything else goes by the clock.
      s.t = m.speed ? s.t + went / abs(m.speed) : ((now - hunter.moveAt) / 1000) * (name === 'lunge' ? LEAP.rate : 1) + (name === 'lunge' ? LEAP.from : 0);
      const p = stance(kind, name, s.t, bones), on = m.speed ? 0 : p.travel, yaw = hunter.yaw + p.yaw, atX = x + sin(hunter.yaw) * on, atZ = z + cos(hunter.yaw) * on;
      if (!s.here) Object.assign(s, { here: true, x: atX, z: atZ, yaw, offX: 0, offZ: 0, offYaw: 0 });
      // A new move, or news from the server, never makes it jump: the difference fades.
      if (fresh || hypot(atX + s.offX - s.x, atZ + s.offZ - s.z) > 0.5) Object.assign(s, { offX: s.x - atX, offZ: s.z - atZ });
      const fade = exp(-9 * dt), blend = shown.size ? 1 - exp(-(leaps ? 22 : 13) * dt) : 1;
      Object.assign(s, { offX: s.offX * fade, offZ: s.offZ * fade });
      s.yaw += angleDelta(s.yaw, yaw) * (leaps ? 1 - exp(-20 * dt) : 1 - exp(-9 * dt));
      Object.assign(s, { x: atX + s.offX, z: atZ + s.offZ });
      for (const [b, to] of p.turns) { const q = shown.get(b); if (q) rig.turn(b, q.slerp(to, blend)); else { shown.set(b, to.clone()); rig.turn(b, to); } }
      s.hips.lerp(p.hips, blend);
      rig.shift('root', s.hips);
      // On four feet the body follows the slope; on two it stays upright.
      const four = kind === 'bear' || name === 'run', long = 0.4, slope = four ? (floor(s.x + sin(s.yaw) * long, s.z + cos(s.yaw) * long) - floor(s.x - sin(s.yaw) * long, s.z - cos(s.yaw) * long)) / (2 * long) : 0;
      s.drop += (floor(s.x, s.z) - s.drop) * (s.drop ? 1 - exp(-14 * dt) : 1);
      rig.root.position.set(s.x, s.drop - 0.01, s.z);
      rig.root.rotation.set(-Math.atan(slope), s.yaw, 0, 'YXZ');
      const away = hypot(s.x - camera.position.x, s.z - camera.position.z), simple = away > SIMPLE;
      rig.root.visible = away < REACH;
      rig.mesh(kind).visible = !simple;
      rig.mesh(`${kind}_far`).visible = simple;
      rig.root.updateMatrixWorld(true);
      eyes.forEach((e, i) => skull.localToWorld(e.copy(local[i]!)));
      // Each foot that comes down is heard.
      if (away < 34) for (const l of p.down) if (!s.down.includes(l) && !(kind === 'werewolf' && name !== 'run' && l.startsWith('fore'))) play('step', ground(s.x, s.z, 0), { loud: kind === 'bear' ? 2 : name === 'run' ? 2.1 : 1.3 });
      s.down = p.down;
      return { x: s.x, z: s.z, away, height: kind === 'bear' ? 1.1 : name === 'run' ? 1.3 : 2.2 };
    },
  };
}
/** The voice that goes with a move, and when in it. */
const VOICES: Partial<Record<HunterMove, readonly ['growl' | 'roar', number]>> = { lunge: ['growl', 0], roar: ['roar', 1500], bluff: ['growl', 1500], charge: ['roar', 0], flinch: ['growl', 100] };

/** The werewolf and the bear. Mounted only in the woods and only with scares on, so nobody else ever downloads them. */
export function Hunters() {
  const { nodes } = useGLTF(HUNTERS_URL, false, false), coat = use(picture('hunters', false));
  const all = useMemo(() => {
    const group = new THREE.Group(), fur = furMaterial(coat), dark = new THREE.MeshLambertMaterial({ vertexColors: true });
    dark.onBeforeCompile = addMist;
    const both = HUNTERS.map((k) => creature(k, nodes, fur, dark)), pale = fogBehind(9, 5), shine = new THREE.BufferGeometry();
    shine.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage));
    const glow = { value: 0 }, eyes = new THREE.Points(shine, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { spot: { value: softSpot() }, glow },
      vertexShader: 'void main() { vec4 mv = viewMatrix * vec4( position, 1.0 ); mv.xyz *= 1.0 - min( 0.045, 0.0025 * - mv.z ); gl_PointSize = clamp( 80.0 / max( 0.5, - mv.z ), 5.0, 20.0 ); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D spot; uniform float glow;\nvoid main() { float a = texture2D( spot, gl_PointCoord ).a; gl_FragColor = vec4( vec3( 1.0, 0.6, 0.2 ) * a * 1.6, a * glow ); }',
    }));
    eyes.frustumCulled = false;
    eyes.renderOrder = 8;
    group.add(...both.map((c) => c.rig.root), pale, eyes);
    return { group, both, fur, pale, shine, eyes, glow, here: 0, heard: 0 };
  }, [nodes, coat]);
  const { gl, camera, scene } = useThree();
  useEffect(() => { prepare(gl, all.group, camera, scene); return () => all.shine.dispose(); }, [all, gl, camera, scene]);
  useFrame(({ camera, clock }, dtRaw) => {
    const dt = min(dtRaw, 0.1), now = performance.now(), { fur, glow, eyes, shine, pale } = all;
    // Whatever caught you stays until the screen is dark.
    const there = hunter.shown || now - still.wokenAt < 900;
    all.here = there ? min(1, all.here + dt * 1.2) : max(0, all.here - dt * 1.1);
    fur.gone.value = (1 - all.here) * 1.01;
    glow.value = 0;
    pale.visible = false;
    eyes.visible = all.here > 0;
    for (const c of all.both) {
      if (c.kind !== hunter.kind || all.here <= 0) { c.rest(); continue; }
      const at = c.move(dt, now, camera), voice = VOICES[hunter.move], t = clock.elapsedTime;
      if (voice && all.heard !== hunter.moveAt && now - hunter.moveAt > voice[1]) { all.heard = hunter.moveAt; play(voice[0], ground(at.x, at.z, 1.2)); }
      setFog(pale, camera, at.x, woodsHeight(at.x, at.z) + at.height, at.z, 1.8, 0.5 * all.here * (1 - max(0, min(1, (at.away - 34) / 14))));
      // Only the werewolf's eyes shine, and it blinks.
      const facing = cos(Math.atan2(camera.position.x - at.x, camera.position.z - at.z) - c.rig.root.rotation.y);
      if (c.kind === 'werewolf') glow.value = all.here * 0.75 * (sin(t * 0.8) > -0.985 ? 1 : 0) * (facing > -0.1 || at.away > 60 ? 1 : 0);
      const p = shine.getAttribute('position') as THREE.BufferAttribute;
      c.eyes.forEach((e, i) => p.setXYZ(i, e.x, e.y, e.z));
      p.needsUpdate = true;
    }
  }, -0.3);
  return <primitive object={all.group} />;
}
