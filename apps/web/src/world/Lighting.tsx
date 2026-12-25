import { type DayPart, PROPS, between, dayPlan, istDay, istMinute, lampsLit, sunAt } from '@iter/shared';
import { Environment, Lightformer, Stars } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { campusNow, follow, onDay } from '../clock.ts';
import { me } from '../net.ts';
import { get, set, useStore } from '../store.ts';
import { DAY_SUN, sunBounce } from './bakedLight.ts';
import { gradeUniforms, showGrade } from './grading.ts';

const col = (c: string) => new THREE.Color(c);
/**
 * How the campus looks when each part of the day is at its fullest; packages/shared/src/schedule.ts says when that is, and the light blends from one to the next.
 * `day` paints the sky blue, and `late` goes from the day's surroundings and colours (0) to the evening's (1). By night `color` and `intensity` are the moon's.
 */
const PHASES = {
  night: { color: col('#93a6e4'), intensity: 0.95, hemi: 0.95, env: 0.5, fog: col('#20263f'), haze: 0.003, night: col('#101b41'), gain: 0, day: 0, rayleigh: 2.4, turbidity: 5, mie: 0.006, late: 1 },
  dawn: { color: col('#ffb48c'), intensity: 2.5, hemi: 0.8, env: 0.8, fog: col('#cfa79b'), haze: 0.0044, night: col('#3a4a78'), gain: 0.6, day: 0, rayleigh: 2.4, turbidity: 6, mie: 0.005, late: 1 },
  morning: { color: col('#ffe0b8'), intensity: 4, hemi: 0.75, env: 0.62, fog: col('#d2d3cc'), haze: 0.004, night: col('#33465a'), gain: 0.44, day: 1, rayleigh: 1.5, turbidity: 5, mie: 0.004, late: 0 },
  noon: { color: col('#fff1dc'), intensity: 4.5, hemi: 0.85, env: 0.66, fog: col('#cdd4d8'), haze: 0.0032, night: col('#33465a'), gain: 0.44, day: 1, rayleigh: 1.2, turbidity: 4, mie: 0.003, late: 0 },
  afternoon: { color: col('#ffd2a0'), intensity: 4.1, hemi: 0.75, env: 0.6, fog: col('#cfcabf'), haze: 0.0036, night: col('#33465a'), gain: 0.44, day: 1, rayleigh: 1.5, turbidity: 6, mie: 0.004, late: 0 },
  golden: { color: col('#ff9a55'), intensity: 2.9, hemi: 0.75, env: 0.85, fog: col('#c98d6a'), haze: 0.0036, night: col('#1c2c56'), gain: 0.8, day: 0, rayleigh: 2.2, turbidity: 9, mie: 0.005, late: 1 },
  dusk: { color: col('#8fa2e0'), intensity: 0.95, hemi: 1, env: 0.7, fog: col('#48456a'), haze: 0.003, night: col('#22356f'), gain: 0.6, day: 0, rayleigh: 2.4, turbidity: 5, mie: 0.006, late: 1 },
} as const satisfies Record<DayPart, unknown>;
type Phase = (typeof PHASES)['night'];
type Numbers = { [K in keyof Phase]: number extends Phase[K] ? K : Phase[K] extends number ? K : never }[keyof Phase];
const MOON = new THREE.Vector3(-0.78, 0.46, 0.42).normalize(), DAY = new THREE.Vector3(...DAY_SUN).normalize();
/** Sun light comes in no lower than this, or every shadow would run off the shadow map. */
const LOWEST = 0.2;
/** Which way the sun of the evening photograph stands. The day's is turned to match, and the scene turns both to the real one. */
const PHOTO_SUN = Math.atan2(-0.78, 0.42), DAY_TURN = Math.atan2(DAY_SUN[0], DAY_SUN[2]) - PHOTO_SUN;
const { lerp, smoothstep } = THREE.MathUtils;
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

/** Two photographed skies and their surroundings (assets/blender/skies.py), mixed as the day goes. They light everything, and show in glass. */
class Photos {
  private maps: Partial<Record<'day' | 'evening', THREE.DataTexture>> = {};
  private asked = new Set<string>();
  private target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { day: { value: null }, evening: { value: null }, late: { value: 0 }, turn: { value: DAY_TURN / (2 * Math.PI) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 1.0, 1.0 ); }',
    // Bearings and picture columns count in opposite directions.
    fragmentShader: 'uniform sampler2D day; uniform sampler2D evening; uniform float late; uniform float turn; varying vec2 vUv; void main() { gl_FragColor = vec4( mix( texture2D( day, vec2( vUv.x - turn, vUv.y ) ).rgb, texture2D( evening, vUv ).rgb, late ), 1.0 ); }',
  }));
  private mixed = -1;
  /** The mix, remade when it has moved on a step. Undefined until its pictures are here. */
  at(gl: THREE.WebGLRenderer, late: number): THREE.Texture | undefined {
    const step = Math.round(late * 24) / 24, need = [...(step < 1 ? ['day' as const] : []), ...(step > 0 ? ['evening' as const] : [])];
    for (const k of need) if (!this.asked.has(k)) {
      this.asked.add(k);
      new EXRLoader().load(`${import.meta.env.BASE_URL}env/${k}.exr`, (t) => { t.wrapS = THREE.RepeatWrapping; this.maps[k] = t; }, undefined, () => console.warn(`The ${k} sky did not load; keeping the plain light`));
    }
    if (step !== this.mixed && need.every((k) => this.maps[k])) {
      this.mixed = step;
      const { day, evening } = this.maps, any = (day ?? evening)!, was = gl.getRenderTarget();
      this.target.setSize(any.image.width, any.image.height);
      Object.assign(this.target.texture, { mapping: THREE.EquirectangularReflectionMapping, needsPMREMUpdate: true });
      Object.assign((this.quad.material as THREE.ShaderMaterial).uniforms, { day: { value: day ?? any }, evening: { value: evening ?? any }, late: { value: step } });
      gl.setRenderTarget(this.target);
      this.quad.render(gl);
      gl.setRenderTarget(was);
    }
    return this.mixed < 0 ? undefined : this.target.texture;
  }
  dispose() { this.target.dispose(); this.quad.material.dispose(); this.quad.dispose(); for (const t of Object.values(this.maps)) t.dispose(); }
}
/** The photographs are brighter than the panels, and bring the sky's own colours, so the plain sky light steps back. */
const PHOTO = { day: 0.6, evening: 0.36, hemi: 0.4 };

const PANELS = {
  day: { mid: col('#b9c4cd'), top: col('#7f9fc0'), low: col('#e6ddcd'), ground: col('#8d8168'), sun: col('#ffdcae') },
  evening: { mid: col('#5a5f92'), top: col('#26366e'), low: col('#e08a5c'), ground: col('#3a3436'), sun: col('#ff9a55') },
};
/** The same without a download, for Low and until the photographs arrive: a sky dome of light panels, rendered once per change. */
function Reflections({ late, high }: { late: number; high: boolean }) {
  const mix = (k: keyof typeof PANELS.day) => `#${PANELS.day[k].clone().lerp(PANELS.evening[k], late).getHexString()}`, c = { mid: mix('mid'), top: mix('top'), low: mix('low'), ground: mix('ground'), sun: mix('sun') };
  return (
    <Environment resolution={high ? 128 : 64} frames={1}>
      <color attach="background" args={[c.mid]} />
      <Lightformer form="rect" color={c.top} position={[0, 9, 0]} scale={[16, 16, 1]} />
      <Lightformer form="rect" color={c.ground} position={[0, -5, 0]} scale={[60, 60, 1]} />
      {[0, 1, 2, 3].map((i) => (
        <Lightformer key={i} form="rect" color={c.low} intensity={lerp(1, [0.35, 0.5, 0.6, 1.4][i]!, late)}
          position={[Math.sin((i * Math.PI) / 2) * 12, -0.5, Math.cos((i * Math.PI) / 2) * 12]} scale={[24, 5, 1]} />
      ))}
      <Lightformer form="circle" color={c.sun} intensity={lerp(9, 5, late)} position={[Math.sin(PHOTO_SUN) * 9.5, lerp(5, 2.4, late), Math.cos(PHOTO_SUN) * 9.5]} scale={2} />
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
  const photos = useMemo(() => new Photos(), []), sunNow = useMemo(() => new THREE.Vector3(), []), dir = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => () => { photos.dispose(); scene.environment = null; scene.environmentRotation.set(0, 0, 0); }, [photos, scene]);
  /** What the panels show, and whether photographs have taken over. */
  const [plain, setPlain] = useState<number | null>(0);
  const shown = useRef<number | undefined>(undefined), fixed = useRef(1), drawnAt = useRef(-1), nextPick = useRef(0), frame = useRef(0), ready = useRef('');

  useFrame(({ clock, gl }, delta) => {
    const dt = Math.min(delta, 0.1), told = campusNow(), now = told ?? 0, plan = dayPlan(istDay(now)), peak = (p: DayPart) => plan.parts.find((q) => q.part === p)!.at;
    const { view: asked } = get(), view = told === undefined ? 'day' : asked;
    const wanted = view === 'campus' ? istMinute(now) : peak(view === 'day' ? 'afternoon' : 'dusk');
    shown.current = follow(shown.current ?? wanted, wanted, dt);
    const lit = view === 'campus' ? lampsLit(now) : view === 'evening';
    if (lit !== get().evening) set({ evening: lit });
    // "Day" keeps the sun that the light baked for the garden and the gate was made with.
    fixed.current += (Number(view === 'day') - fixed.current) * (1 - Math.exp(-2.2 * dt));

    const { from, to, f } = between(plan, shown.current), a = PHASES[from], b = PHASES[to], num = (k: Numbers) => lerp(a[k], b[k], f);
    // The sun moves in steps of ten seconds: often enough to look still, and shadow edges do not crawl in every frame.
    const step = Math.round(shown.current * 6) / 6 + fixed.current;
    if (step !== drawnAt.current) {
      drawnAt.current = step;
      const p = sunAt(onDay(now, shown.current));
      sunNow.set(p.x, p.y, p.z).lerp(DAY, fixed.current > 0.999 ? 1 : fixed.current).normalize();
    }
    // Sun and moon never shine together: one has faded out before the other, from its own side, fades in.
    const moon = 1 - smoothstep(sunNow.y, -0.096, -0.035), up = smoothstep(sunNow.y, -0.035, 0.05);
    if (moon > 0) dir.copy(MOON);
    else dir.copy(sunNow).setY(Math.max(LOWEST, sunNow.y)).normalize();

    const s = sun.current!, u = sky.material.uniforms, late = num('late');
    u.sunPosition!.value.set(sunNow.x, Math.max(sunNow.y, -0.015), sunNow.z);
    for (const k of ['gain', 'day', 'rayleigh', 'turbidity'] as const) u[k]!.value = num(k);
    u.mieCoefficient!.value = num('mie');
    u.night!.value.copy(a.night).lerp(b.night, f);
    u.haze!.value.copy(fog.current!.color.copy(a.fog).lerp(b.fog, f));
    u.time!.value = clock.elapsedTime;
    u.cloudCoverage!.value = high || num('day') > 0 ? 0.36 : 0; // clouds cost several noise lookups per sky pixel
    fog.current!.density = num('haze');
    scene.fog = fog.current; // the woods may have put theirs there
    s.color.copy(a.color).lerp(b.color, f);
    s.intensity = num('intensity') * Math.max(moon, up);
    sunBounce.value.copy(s.color).multiplyScalar(s.intensity * smoothstep(dir.dot(DAY), 0.9, 0.99));
    const photo = quality === 'low' ? undefined : photos.at(gl, late);
    if (photo) scene.environment = photo;
    const panels = photo ? null : Math.round(late * 8) / 8;
    if (panels !== plain) setPlain(panels);
    scene.environmentRotation.set(0, Math.atan2(sunNow.x, sunNow.z) - PHOTO_SUN, 0);
    hemi.current!.intensity = num('hemi') * (photo ? PHOTO.hemi : 1);
    scene.environmentIntensity = num('env') * (photo ? lerp(PHOTO.day, PHOTO.evening, late) : 1);
    stars.current!.visible = moon > 0.6;
    showGrade('day', 'evening', late);

    // A high sun sees the shadowed ground in full, a low one foreshortened, with the roofs standing above it.
    const eye = s.shadow.camera, top = reach * Math.min(1.1, dir.y + 0.25), bottom = -reach * Math.min(1.05, dir.y + 0.05);
    if (Math.abs(eye.top - top) > 0.5) { Object.assign(eye, { top, bottom }); eye.updateProjectionMatrix(); }

    // Snap to a grid so shadow edges do not shimmer while walking.
    const x = Math.round(me.x / 4) * 4, z = Math.round(me.z / 4) * 4;
    s.position.set(x, 0, z).addScaledVector(dir, 150);
    s.target.position.set(x, 0, z);
    s.target.updateMatrixWorld();
    // Shadows are redrawn every other frame: half the cost, and walking shadows still look smooth.
    s.shadow.autoUpdate = false;
    if (frame.current++ % 2 === 0) s.shadow.needsUpdate = true;

    // Lamps on or off means other shaders for everything. One frame of the opposite while someone arrives has them made then, and not in the middle of a match at sunset.
    const prepare = get().status === 'online' && ready.current !== quality;
    if (prepare) ready.current = quality;
    lamps.current!.visible = lit !== prepare;

    if (!lit || clock.elapsedTime < nextPick.current) return;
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
      {plain !== null && <Reflections key={plain} late={plain} high={high} />}
      <hemisphereLight ref={hemi} args={['#cfdff2', '#97886a', 0.75]} />
      <directionalLight key={quality} ref={sun} castShadow shadow-mapSize={[SHADOW_MAP[quality], SHADOW_MAP[quality]]}
        shadow-bias={-0.0004} shadow-normalBias={high ? 0.06 : 0.12} shadow-radius={high ? 3.5 : 2}>
        <orthographicCamera attach="shadow-camera" args={[-reach, reach, reach, -reach, 10, 300]} />
      </directionalLight>
      {/* A few real lights hop between the nearest lamps; the count is fixed so shaders never recompile while walking. By day they are off: every pixel would still pay for them. */}
      <group ref={lamps} visible={false}>
        {Array.from({ length: high ? 4 : 2 }, (_, i) => <pointLight key={i} color="#ffb26b" intensity={evening ? 42 : 0} distance={18} decay={1.8} />)}
      </group>
    </>
  );
}
