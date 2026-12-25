import { PROPS } from '@iter/shared';
import { Environment, Lightformer, Stars } from '@react-three/drei';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { me } from '../net.ts';
import { useStore } from '../store.ts';
import { DAY_SUN, sunBounce } from './bakedLight.ts';
import { gradeUniforms, showGrade } from './grading.ts';
import { Loaded } from './HeroGate.tsx';

const col = (c: string) => new THREE.Color(c);
/** Late afternoon, golden hour and twilight. `sun` is where the light comes from; `sunY` is where the sun sits in the sky, which may be below the horizon. */
const PHASES = [
  { sun: new THREE.Vector3(...DAY_SUN), sunY: 0.34, color: col('#ffd2a0'), intensity: 4.1, hemi: 0.75, env: 0.6, fog: col('#cfcabf'), haze: 0.0036, night: col('#33465a'), gain: 0.44, day: 1, rayleigh: 1.5, turbidity: 6, mie: 0.004 },
  { sun: new THREE.Vector3(-0.86, 0.26, 0.43), sunY: 0.03, color: col('#ff9a55'), intensity: 2.9, hemi: 0.75, env: 0.85, fog: col('#c98d6a'), haze: 0.0036, night: col('#1c2c56'), gain: 0.8, day: 0, rayleigh: 2.2, turbidity: 9, mie: 0.005 },
  { sun: new THREE.Vector3(-0.78, 0.46, 0.42), sunY: -0.015, color: col('#8fa2e0'), intensity: 0.95, hemi: 1, env: 0.7, fog: col('#48456a'), haze: 0.003, night: col('#22356f'), gain: 0.6, day: 0, rayleigh: 2.4, turbidity: 5, mie: 0.006 },
] as const;
type Key<T> = { [K in keyof (typeof PHASES)[0]]: (typeof PHASES)[0][K] extends T ? K : never }[keyof (typeof PHASES)[0]];
const DUSK_SECONDS = 45; // from golden hour to twilight
const REACH = { high: 70, balanced: 70, low: 35 }; // half the width of the shadowed square around the player
const SHADOW_MAP = { high: 2048, balanced: 1024, low: 512 };
const LAMPS = [...PROPS.lamps, ...PROPS.rings];

/** three.js's physical sky for the evening. By day it only supplies the clouds: its scattering whites out half the sky round a low sun, so the blue is painted. */
function makeSky() {
  const sky = new Sky(), m = sky.material, was = 'gl_FragColor = vec4( texColor, 1.0 );', cloud = 'texColor = mix( texColor, cloudAerial, alpha );';
  Object.assign(m.uniforms, gradeUniforms, { gain: { value: 1 }, day: { value: 0 }, night: { value: new THREE.Color() }, haze: { value: new THREE.Color() } });
  if (!m.fragmentShader.includes(was) || !m.fragmentShader.includes(cloud)) throw new Error('three.js changed its Sky shader');
  m.fragmentShader = `#include <grade_pars_fragment>\nuniform float gain; uniform float day; uniform vec3 night; uniform vec3 haze; float cloudy = 0.0;\n${m.fragmentShader.replace(cloud, `${cloud}\ncloudy = alpha;`).replace(was, `
    texColor *= gain;
    texColor /= 1.0 + 0.55 * max( texColor.r, max( texColor.g, texColor.b ) ); // soft shoulder: no white hole round the sun
    texColor += night * ( 0.35 + 0.65 * sqrt( max( direction.y, 0.0 ) ) );
    float up = max( direction.y, 0.0 ), glow = pow( max( cosTheta, 0.0 ), 9.0 );
    vec3 blue = mix( vec3( 0.36, 0.62, 0.95 ), vec3( 0.06, 0.2, 0.58 ), pow( up, 0.6 ) );
    blue = mix( blue, vec3( 1.0, 0.86, 0.66 ), glow * 0.3 * ( 1.0 - up ) );
    blue = mix( blue, vec3( 1.05, 1.02, 0.98 ), cloudy * 0.8 );
    texColor = mix( texColor, blue, day );
    gl_FragColor = vec4( mix( haze, texColor, smoothstep( -0.01, 0.2, direction.y ) ), 1.0 );`)}`;
  m.fragmentShader = m.fragmentShader.replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\n#include <grade_fragment>');
  sky.scale.setScalar(800);
  sky.frustumCulled = false;
  Object.assign(m.uniforms.cloudElevation!, { value: 0.6 });
  return sky;
}

/** A photographed sky and its surroundings, turned to match our sun by assets/blender/skies.py. It lights everything, and shows in glass. */
function PhotoSky({ evening }: { evening: boolean }) {
  const scene = useThree((s) => s.scene), map = useLoader(EXRLoader, `${import.meta.env.BASE_URL}env/${evening ? 'evening' : 'day'}.exr`);
  useLayoutEffect(() => {
    map.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = map;
    return () => { scene.environment = null; };
  }, [scene, map]);
  return null;
}
/** The photographs are brighter than the panels, and bring the sky's own colours, so the plain sky light steps back. */
const PHOTO = { day: 0.6, evening: 0.36, hemi: 0.4 };

/** The same without a download, for Low and until the photograph arrives: a sky dome of light panels, rendered once per change. */
function Reflections({ evening, high }: { evening: boolean; high: boolean }) {
  const c = evening
    ? { mid: '#5a5f92', top: '#26366e', low: '#e08a5c', ground: '#3a3436', sun: '#ff9a55' }
    : { mid: '#b9c4cd', top: '#7f9fc0', low: '#e6ddcd', ground: '#8d8168', sun: '#ffdcae' };
  return (
    <Environment resolution={high ? 128 : 64} frames={1}>
      <color attach="background" args={[c.mid]} />
      <Lightformer form="rect" color={c.top} position={[0, 9, 0]} scale={[16, 16, 1]} />
      <Lightformer form="rect" color={c.ground} position={[0, -5, 0]} scale={[60, 60, 1]} />
      {[0, 1, 2, 3].map((i) => (
        <Lightformer key={i} form="rect" color={c.low} intensity={evening ? [0.35, 0.5, 0.6, 1.4][i]! : 1}
          position={[Math.sin((i * Math.PI) / 2) * 12, -0.5, Math.cos((i * Math.PI) / 2) * 12]} scale={[24, 5, 1]} />
      ))}
      <Lightformer form="circle" color={c.sun} intensity={evening ? 5 : 9} position={evening ? [-9, 2.4, 4.5] : [-8, 5, -3.6]} scale={2} />
    </Environment>
  );
}

export function Lighting() {
  const evening = useStore((s) => s.evening), quality = useStore((s) => s.quality), high = quality === 'high', reach = REACH[quality];
  const scene = useThree((s) => s.scene);
  const sun = useRef<THREE.DirectionalLight>(null), hemi = useRef<THREE.HemisphereLight>(null), fog = useRef<THREE.FogExp2>(null);
  const lamps = useRef<THREE.Group>(null), stars = useRef<THREE.Group>(null);
  const sky = useMemo(makeSky, []);
  useEffect(() => () => { sky.geometry.dispose(); sky.material.dispose(); }, [sky]);
  const phase = useRef(evening ? 2 : 0), nextPick = useRef(0), frame = useRef(0);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.1);
    phase.current = evening ? Math.min(2, phase.current + (phase.current < 1 ? dt * 0.7 : dt / DUSK_SECONDS)) : Math.max(0, phase.current - dt * 1.4);
    const i = Math.min(1, Math.floor(phase.current)), f = phase.current - i, a = PHASES[i]!, b = PHASES[i + 1]!;
    const num = (k: Key<number>) => THREE.MathUtils.lerp(a[k], b[k], f);
    const s = sun.current!, u = sky.material.uniforms;
    const dir = s.position.copy(a.sun).lerp(b.sun, f).normalize();
    u.sunPosition!.value.set(dir.x, num('sunY'), dir.z);
    for (const k of ['gain', 'day', 'rayleigh', 'turbidity'] as const) u[k]!.value = num(k);
    u.mieCoefficient!.value = num('mie');
    u.night!.value.copy(a.night).lerp(b.night, f);
    u.haze!.value.copy(fog.current!.color.copy(a.fog).lerp(b.fog, f));
    u.time!.value = clock.elapsedTime;
    u.cloudCoverage!.value = high || !evening ? 0.36 : 0; // clouds cost several noise lookups per sky pixel
    fog.current!.density = num('haze');
    scene.fog = fog.current; // the woods may have put theirs there
    s.color.copy(a.color).lerp(b.color, f);
    s.intensity = num('intensity');
    sunBounce.value.copy(s.color).multiplyScalar(s.intensity * Math.max(0, 1 - phase.current));
    const photo = scene.environment?.mapping === THREE.EquirectangularReflectionMapping;
    hemi.current!.intensity = num('hemi') * (photo ? PHOTO.hemi : 1);
    scene.environmentIntensity = num('env') * (photo ? THREE.MathUtils.lerp(PHOTO.day, PHOTO.evening, Math.min(1, phase.current)) : 1);
    stars.current!.visible = phase.current > 1.5;
    showGrade('day', 'evening', Math.min(1, phase.current));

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
      <fogExp2 ref={fog} attach="fog" args={['#cfcabf', 0.0036]} />
      {quality === 'low' ? <Reflections evening={evening} high={false} /> : <Loaded plain={<Reflections evening={evening} high={high} />}><PhotoSky evening={evening} /></Loaded>}
      <hemisphereLight ref={hemi} args={['#cfdff2', '#97886a', 0.75]} />
      {/* Seen from a sun this low, the same ground fills only half the height, plus room for the roofs. */}
      <directionalLight key={quality} ref={sun} castShadow shadow-mapSize={[SHADOW_MAP[quality], SHADOW_MAP[quality]]}
        shadow-bias={-0.0004} shadow-normalBias={high ? 0.06 : 0.12} shadow-radius={high ? 3.5 : 2}>
        <orthographicCamera attach="shadow-camera" args={[-reach, reach, reach * 0.75, -reach * 0.55, 10, 300]} />
      </directionalLight>
      {/* A few real lights hop between the nearest lamps; the count is fixed so shaders never recompile while walking. By day they are off: every pixel would still pay for them. */}
      <group ref={lamps} visible={evening}>
        {Array.from({ length: high ? 4 : 2 }, (_, i) => <pointLight key={i} color="#ffb26b" intensity={evening ? 42 : 0} distance={18} decay={1.8} />)}
      </group>
    </>
  );
}
