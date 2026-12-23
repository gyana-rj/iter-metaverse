import { PROPS } from '@iter/shared';
import { Environment, Lightformer, Stars } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { me } from '../net.ts';
import { useStore } from '../store.ts';

const col = (c: string) => new THREE.Color(c);
/** Day, golden hour and twilight. `sun` is where the light comes from; `sunY` is where the sun sits in the sky, which may be below the horizon. */
const PHASES = [
  { sun: new THREE.Vector3(0.62, 0.62, -0.48), sunY: 0.62, color: col('#ffe9c9'), intensity: 3.6, hemi: 0.35, env: 0.62, fog: col('#bccbd3'), night: col('#0a2c5c'), gain: 0.3, rayleigh: 1.3, turbidity: 3, mie: 0.004 },
  { sun: new THREE.Vector3(-0.86, 0.26, 0.43), sunY: 0.03, color: col('#ff9a55'), intensity: 2.6, hemi: 0.4, env: 0.7, fog: col('#c98d6a'), night: col('#1c2c56'), gain: 0.8, rayleigh: 2.2, turbidity: 9, mie: 0.005 },
  { sun: new THREE.Vector3(-0.78, 0.46, 0.42), sunY: -0.015, color: col('#8fa2e0'), intensity: 0.7, hemi: 0.45, env: 0.5, fog: col('#48456a'), night: col('#22356f'), gain: 0.6, rayleigh: 2.4, turbidity: 5, mie: 0.006 },
] as const;
type Key<T> = { [K in keyof (typeof PHASES)[0]]: (typeof PHASES)[0][K] extends T ? K : never }[keyof (typeof PHASES)[0]];
const DUSK_SECONDS = 45; // from golden hour to twilight
const REACH = 70; // half the width of the shadowed square around the player
const LAMPS = [...PROPS.lamps, ...PROPS.rings];

/** three.js's physical sky, toned to the scene's exposure and melted into the haze at the horizon. */
function makeSky() {
  const sky = new Sky(), m = sky.material, was = 'gl_FragColor = vec4( texColor, 1.0 );';
  Object.assign(m.uniforms, { gain: { value: 1 }, night: { value: new THREE.Color() }, haze: { value: new THREE.Color() } });
  if (!m.fragmentShader.includes(was)) throw new Error('three.js changed its Sky shader');
  m.fragmentShader = `uniform float gain; uniform vec3 night; uniform vec3 haze;\n${m.fragmentShader.replace(was, `
    texColor = min( texColor * gain, vec3( 1.2 ) ) + night * ( 0.35 + 0.65 * sqrt( max( direction.y, 0.0 ) ) );
    gl_FragColor = vec4( mix( haze, texColor, smoothstep( -0.01, 0.13, direction.y ) ), 1.0 );`)}`;
  sky.scale.setScalar(800);
  sky.frustumCulled = false;
  Object.assign(m.uniforms.cloudElevation!, { value: 0.6 });
  return sky;
}

/** What glass and metal reflect: a sky dome of light panels, rendered once per change. Nothing is downloaded. */
function Reflections({ evening, high }: { evening: boolean; high: boolean }) {
  const c = evening
    ? { mid: '#5a5f92', top: '#26366e', low: '#e08a5c', ground: '#3a3436', sun: '#ff9a55' }
    : { mid: '#b4c6d4', top: '#6d9ac8', low: '#ece9e0', ground: '#8f8a72', sun: '#fff0d0' };
  return (
    <Environment resolution={high ? 128 : 64} frames={1}>
      <color attach="background" args={[c.mid]} />
      <Lightformer form="rect" color={c.top} position={[0, 9, 0]} scale={[16, 16, 1]} />
      <Lightformer form="rect" color={c.ground} position={[0, -5, 0]} scale={[60, 60, 1]} />
      {[0, 1, 2, 3].map((i) => (
        <Lightformer key={i} form="rect" color={c.low} intensity={evening ? [0.35, 0.5, 0.6, 1.4][i]! : 1}
          position={[Math.sin((i * Math.PI) / 2) * 12, -0.5, Math.cos((i * Math.PI) / 2) * 12]} scale={[24, 5, 1]} />
      ))}
      <Lightformer form="circle" color={c.sun} intensity={evening ? 5 : 9} position={evening ? [-9, 2.4, 4.5] : [6, 6, -5]} scale={2} />
    </Environment>
  );
}

export function Lighting() {
  const evening = useStore((s) => s.evening), high = useStore((s) => s.quality === 'high');
  const scene = useThree((s) => s.scene);
  const sun = useRef<THREE.DirectionalLight>(null), hemi = useRef<THREE.HemisphereLight>(null), fog = useRef<THREE.FogExp2>(null);
  const lamps = useRef<THREE.Group>(null), stars = useRef<THREE.Group>(null);
  const sky = useMemo(makeSky, []);
  useEffect(() => () => { sky.geometry.dispose(); sky.material.dispose(); }, [sky]);
  const phase = useRef(evening ? 1 : 0), nextPick = useRef(0), frame = useRef(0);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    phase.current = evening ? Math.min(2, phase.current + (phase.current < 1 ? dt * 0.7 : dt / DUSK_SECONDS)) : Math.max(0, phase.current - dt * 1.4);
    const i = Math.min(1, Math.floor(phase.current)), f = phase.current - i, a = PHASES[i]!, b = PHASES[i + 1]!;
    const num = (k: Key<number>) => THREE.MathUtils.lerp(a[k], b[k], f);
    const s = sun.current!, u = sky.material.uniforms;
    const dir = s.position.copy(a.sun).lerp(b.sun, f).normalize();
    u.sunPosition!.value.set(dir.x, num('sunY'), dir.z);
    for (const k of ['gain', 'rayleigh', 'turbidity'] as const) u[k]!.value = num(k);
    u.mieCoefficient!.value = num('mie');
    u.night!.value.copy(a.night).lerp(b.night, f);
    u.haze!.value.copy(fog.current!.color.copy(a.fog).lerp(b.fog, f));
    u.time!.value = clock.elapsedTime;
    u.cloudCoverage!.value = high ? 0.36 : 0; // clouds cost several noise lookups per sky pixel
    s.color.copy(a.color).lerp(b.color, f);
    s.intensity = num('intensity');
    hemi.current!.intensity = num('hemi');
    scene.environmentIntensity = num('env');
    stars.current!.visible = phase.current > 1.5;

    // Snap to a grid so shadow edges do not shimmer while walking.
    const x = Math.round(me.x / 4) * 4, z = Math.round(me.z / 4) * 4;
    dir.multiplyScalar(150);
    dir.x += x;
    dir.z += z;
    s.target.position.set(x, 0, z);
    s.target.updateMatrixWorld();
    // Shadows are redrawn every other frame: half the cost, and walking shadows still look smooth.
    s.shadow.autoUpdate = false;
    if (frame.current++ % 2 === 0) s.shadow.needsUpdate = true;

    if (!evening || clock.elapsedTime < nextPick.current) return;
    nextPick.current = clock.elapsedTime + 0.3;
    const near = LAMPS.map((l) => ({ l, d: (l[0] - me.x) ** 2 + (l[1] - me.z) ** 2 })).sort((p, q) => p.d - q.d);
    lamps.current!.children.forEach((c, n) => {
      const l = near[n]!.l;
      c.position.set(l[0] + Math.sin(l[2]) * l[3], 4.7 * l[3], l[1] + Math.cos(l[2]) * l[3]);
    });
  });

  return (
    <>
      <primitive object={sky} />
      <group ref={stars} visible={false}><Stars radius={300} depth={40} count={900} factor={7} saturation={0} fade speed={0.4} /></group>
      <fogExp2 ref={fog} attach="fog" args={['#bccbd3', 0.003]} />
      <Reflections evening={evening} high={high} />
      <hemisphereLight ref={hemi} args={['#dcebff', '#8f8566', 0.35]} />
      <directionalLight key={String(high)} ref={sun} castShadow shadow-mapSize={high ? [2048, 2048] : [1024, 1024]}
        shadow-bias={-0.0004} shadow-normalBias={high ? 0.06 : 0.12} shadow-radius={high ? 2.5 : 1.5}>
        <orthographicCamera attach="shadow-camera" args={[-REACH, REACH, REACH, -REACH, 10, 300]} />
      </directionalLight>
      {/* A few real lights hop between the nearest lamps; the count is fixed so shaders never recompile while walking. */}
      <group ref={lamps}>
        {Array.from({ length: high ? 4 : 2 }, (_, i) => <pointLight key={i} color="#ffb26b" intensity={evening ? 42 : 0} distance={18} decay={1.8} />)}
      </group>
    </>
  );
}
