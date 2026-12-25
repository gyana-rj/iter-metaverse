import { LOOP, TRAILS, WOODS_GATE, woodsHeight } from '@iter/shared';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { use, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { softSpot } from './Air.tsx';
import { URL, loadSheets } from './Flora.tsx';
import { air } from './air.ts';
import { woodsMaterial } from './leaves.ts';

const o = new THREE.Object3D(), tint = new THREE.Color();

/** Points of light along the path. `home` is how many metres are left to the gate, the shorter way round. */
function wayHome() {
  const start = TRAILS[0]!, at: number[] = [], home: number[] = [];
  const along = (line: typeof LOOP) => { let sum = 0; return line.map(([x, z], i) => { const p = line[i - 1]; if (p) sum += Math.hypot(x - p[0], z - p[1]); return sum; }); };
  const loop = along(LOOP), round = loop.at(-1)!, trail = along(start), last = trail.at(-1)!;
  let next = 0;
  const put = (x: number, z: number, left: number) => { at.push(x, woodsHeight(x, z) + 0.3, z); home.push(left); };
  LOOP.forEach(([x, z], i) => { if (loop[i]! < next) return; next = loop[i]! + 2.2; put(x, z, last + Math.min(loop[i]!, round - loop[i]!)); });
  next = 0;
  start.forEach(([x, z], i) => { if (trail[i]! < next) return; next = trail[i]! + 2.2; put(x, z, Math.hypot(x - WOODS_GATE.x, z - WOODS_GATE.z)); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('home', new THREE.Float32BufferAttribute(home, 1));
  return new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { spot: { value: softSpot() }, time: air.time },
    // Slow waves that run towards the gate.
    vertexShader: 'attribute float home; uniform float time; varying float vGlow;\nvoid main() { vec4 mv = viewMatrix * vec4( position, 1.0 ); mv.z += 0.7; vGlow = ( 0.3 + 0.7 * pow( 0.5 + 0.5 * sin( home * 0.32 + time * 1.7 ), 4.0 ) ) * exp( mv.z * 0.03 ); gl_PointSize = min( 620.0 / max( 1.0, - mv.z ), 90.0 ); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D spot; varying float vGlow;\nvoid main() { float a = texture2D( spot, gl_PointCoord ).a; gl_FragColor = vec4( vec3( 1.0, 0.66, 0.28 ) * a * 1.1, a * vGlow ); }',
  }));
}

/** The five lanterns of Light the Way, each on its stone, and once all of them burn, the way home. Lanterns.tsx makes them glow. */
export function OldLanterns() {
  const { nodes } = useGLTF(URL, false, false), sheets = use(loadSheets()), { lanterns, done } = useStore((s) => s.light);
  const stones = useRef<THREE.InstancedMesh>(null), frames = useRef<THREE.InstancedMesh>(null), glass = useRef<THREE.InstancedMesh>(null);
  const material = useMemo(() => woodsMaterial(sheets, {}, { value: new THREE.Vector4(-2, -1, 60, 66) }), [sheets]), home = useMemo(wayHome, []);
  useLayoutEffect(() => {
    lanterns.forEach((l, i) => {
      const y = woodsHeight(l.x, l.z);
      o.position.set(l.x, y, l.z); o.rotation.set(0, i * 1.9, 0); o.scale.setScalar(0.52);
      o.updateMatrix();
      stones.current!.setMatrixAt(i, o.matrix);
      o.position.y = y + 0.94; o.scale.setScalar(1.7);
      o.updateMatrix();
      frames.current!.setMatrixAt(i, o.matrix);
      glass.current!.setMatrixAt(i, o.matrix);
    });
    for (const x of [stones.current!, frames.current!, glass.current!]) { x.count = lanterns.length; x.instanceMatrix.needsUpdate = true; }
  }, [lanterns]);
  useFrame(({ clock }) => {
    lanterns.forEach((l, i) => glass.current!.setColorAt(i, tint.set(l.lit ? '#ffb866' : '#6b4a26').multiplyScalar(l.lit ? 3.4 : 0.9 + 0.4 * Math.sin(clock.elapsedTime * 0.8 + i * 2))));
    if (glass.current!.instanceColor) glass.current!.instanceColor.needsUpdate = true;
  });
  const shape = (name: string) => (nodes[name] as THREE.Mesh).geometry;
  return (
    <>
      <instancedMesh ref={stones} args={[shape('rock_a'), material, 5]} frustumCulled={false} />
      <instancedMesh ref={frames} args={[shape('hand_lantern'), undefined, 5]} frustumCulled={false}><meshLambertMaterial vertexColors /></instancedMesh>
      <instancedMesh ref={glass} args={[shape('hand_lantern_glass'), undefined, 5]} frustumCulled={false}><meshBasicMaterial /></instancedMesh>
      {done && <primitive object={home} renderOrder={7} />}
    </>
  );
}
