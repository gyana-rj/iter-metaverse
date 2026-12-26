import { GUARD, ZONES, woodsHeight } from '@iter/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { bodyOf } from '../net.ts';
import { get, isDark, useStore } from '../store.ts';
import { shows } from './state.ts';

const GOLD = new THREE.Color('#ffc64a'), SIDES = 72, STRIKE_MS = 1100, /** The staff comes down this long after the call. */ FALL_MS = 460;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** A flat shape on uneven ground: rings of points at `radii`, each ring as strong as `strength` says. */
function hoop(rings: number) {
  const g = new THREE.BufferGeometry(), n = SIDES * rings, index: number[] = [];
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
  for (let r = 0; r < rings - 1; r++) for (let i = 0; i < SIDES; i++) { const a = r * SIDES + i, b = r * SIDES + ((i + 1) % SIDES); index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
  g.setIndex(index);
  return Object.assign(g, {
    lay(x: number, z: number, radii: readonly number[], strength: readonly number[]) {
      const p = g.getAttribute('position'), c = g.getAttribute('color');
      radii.forEach((r, k) => { for (let i = 0; i < SIDES; i++) {
        const a = (i / SIDES) * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
        p.setXYZ(k * SIDES + i, px, woodsHeight(px, pz) + 0.12, pz);
        c.setXYZW(k * SIDES + i, GOLD.r, GOLD.g, GOLD.b, strength[k]!);
      } });
      p.needsUpdate = c.needsUpdate = true;
    },
  });
}
const light = { transparent: true, vertexColors: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false } as const;

/** The strike's ring, the circle of light, and gold marks over whoever is hunted (those only the Guardian is told of). */
function InTheWoods() {
  const ring = useMemo(() => hoop(3), []), disc = useMemo(() => hoop(4), []), strike = useRef<THREE.Mesh>(null), glow = useRef<THREE.Mesh>(null), marks = useRef<THREE.InstancedMesh>(null), power = useRef(0);
  const gem = useMemo(() => new THREE.OctahedronGeometry(0.42).scale(0.7, 1.25, 0.7), []), o = useMemo(() => new THREE.Object3D(), []), where = useRef({ x: 0, z: 0 });
  useFrame(({ camera, clock }, dt) => {
    const now = performance.now(), k = (now - shows.strike.at - FALL_MS) / STRIKE_MS, { danger, players } = get();
    strike.current!.visible = k >= 0 && k < 1;
    if (strike.current!.visible) {
      const r = GUARD.strike * (1 - (1 - k) ** 2), a = 0.95 * (1 - k);
      ring.lay(shows.strike.x, shows.strike.z, [Math.max(0, r - 2.2), Math.max(0, r - 0.25), r], [0, a, 0]);
    }
    const who = players.find((p) => p.guardian), b = who && bodyOf(who.id), lit = !!b && (b.glowUntil ?? 0) > now;
    power.current += (Number(lit) - power.current) * (1 - Math.exp(-3 * Math.min(dt, 0.1)));
    if (lit) where.current = { x: b!.x, z: b!.z };
    glow.current!.visible = power.current > 0.02;
    if (glow.current!.visible) {
      const p = power.current * (calm.matches ? 1 : 0.94 + 0.06 * Math.sin(clock.elapsedTime * 2)), r = GUARD.light;
      disc.lay(where.current.x, where.current.z, [0, r - 0.7, r - 0.08, r + 0.1], [0.2 * p, 0.12 * p, 0.8 * p, 0]);
    }
    const m = marks.current!;
    m.count = Math.min(8, danger.length);
    danger.slice(0, 8).forEach((d, i) => {
      const live = bodyOf(d.id), at = live && live.y > -50 ? live : d;
      o.position.set(at.x, woodsHeight(at.x, at.z) + 3.1 + (calm.matches ? 0 : 0.12 * Math.sin(clock.elapsedTime * 3)), at.z);
      o.scale.setScalar(Math.max(0.4, o.position.distanceTo(camera.position) / 16) * (d.pinned ? 1.4 : 1)); // the same size on screen however far
      o.rotation.y = clock.elapsedTime * 1.2;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <mesh ref={strike} geometry={ring} frustumCulled={false} renderOrder={7}><meshBasicMaterial {...light} /></mesh>
      <mesh ref={glow} geometry={disc} frustumCulled={false} renderOrder={7}><meshBasicMaterial {...light} /></mesh>
      <instancedMesh ref={marks} args={[gem, undefined, 8]} frustumCulled={false} renderOrder={9}><meshBasicMaterial color="#ffd76a" transparent opacity={0.92} depthTest={false} fog={false} toneMapped={false} /></instancedMesh>
    </>
  );
}

const garden = ZONES.find((z) => z.id === 'oyo-garden')!;
const BURSTS = 9, SPARKS = 150, /** Seconds between bursts, and each one's life: slow enough that nothing flashes. */ GAP = 1.5, LIFE = 3.4;
const COLOURS = ['#ffc64a', '#ff9d5c', '#ffe9b0', '#8fe0c0', '#f7a8c4'];
const random = (seed: number) => { let s = seed + 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

/** Nine slow bursts over the garden and a soft light on the grass below. The seed makes them the same for everyone. */
function Fireworks() {
  const points = useRef<THREE.Points>(null), grass = useRef<THREE.Mesh>(null), seed = useRef(-1), evening = useStore(isDark);
  const { g, m, floor } = useMemo(() => {
    const g = new THREE.BufferGeometry(), n = BURSTS * SPARKS;
    for (const [name, size] of [['position', 3], ['way', 3], ['tone', 3], ['from', 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * size), size));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { t: { value: 0 }, day: { value: 0 }, calm: { value: 0 }, high: { value: 1 } },
      vertexShader: `attribute vec3 way; attribute vec3 tone; attribute float from; uniform float t; uniform float calm; uniform float high; varying vec4 vTone;
        void main() {
          float a = t - from, k = clamp( a / ${LIFE.toFixed(1)}, 0.0, 1.0 ), out_ = mix( 1.0 - pow( 1.0 - k, 3.0 ), 0.75, calm );
          vec4 mv = viewMatrix * vec4( position + way * out_ - vec3( 0.0, 5.0 * k * k * ( 1.0 - calm ), 0.0 ), 1.0 );
          float shine = smoothstep( 0.0, 0.16, k ) * ( 1.0 - smoothstep( 0.45, 1.0, k ) );
          vTone = vec4( tone, shine );
          gl_PointSize = a < 0.0 || k >= 1.0 ? 0.0 : min( 34.0, high * 0.8 / max( 1.0, - mv.z ) );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec4 vTone; uniform float day;
        void main() { float a = smoothstep( 0.5, 0.05, length( gl_PointCoord - 0.5 ) ) * vTone.a; gl_FragColor = vec4( vTone.rgb * a, a * mix( 0.15, 1.0, day ) ); }`,
    });
    return { g, m, floor: new THREE.CircleGeometry(30, 40).rotateX(-Math.PI / 2) };
  }, []);
  const soft = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { power: { value: 0 } },
    vertexShader: 'varying vec2 at; void main() { at = position.xz / 30.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'varying vec2 at; uniform float power; void main() { float r = max( 0.0, 1.0 - length( at ) ); gl_FragColor = vec4( vec3( 1.0, 0.76, 0.42 ) * r * r * power, 1.0 ); }',
  }), []);
  useFrame(({ size }) => {
    const { at, seed: s } = shows.fireworks, t = (performance.now() - at) / 1000, on = t < GAP * BURSTS + LIFE;
    points.current!.visible = on;
    grass.current!.visible = on && evening;
    if (!on) return;
    if (seed.current !== at) {
      seed.current = at;
      const r = random(s), [from, way, tone, when] = ['position', 'way', 'tone', 'from'].map((n) => g.getAttribute(n)) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute], v = new THREE.Vector3(), c = new THREE.Color();
      for (let b = 0; b < BURSTS; b++) {
        const x = garden.x + (r() - 0.5) * 34, y = 24 + r() * 9, z = garden.z + (r() - 0.5) * 24, wide = 9 + r() * 5, main = COLOURS[Math.floor(r() * COLOURS.length)]!, other = COLOURS[Math.floor(r() * COLOURS.length)]!;
        for (let i = b * SPARKS; i < (b + 1) * SPARKS; i++) {
          const up = r() * 2 - 1, turn = r() * Math.PI * 2, flat = Math.sqrt(1 - up * up);
          v.set(Math.cos(turn) * flat, up, Math.sin(turn) * flat).multiplyScalar(wide * (0.72 + 0.28 * r()));
          c.set(r() < 0.75 ? main : other);
          from.setXYZ(i, x, y, z); way.setXYZ(i, v.x, v.y, v.z); tone.setXYZ(i, c.r, c.g, c.b); when.setX(i, b * GAP);
        }
      }
      for (const a of [from, way, tone, when]) a.needsUpdate = true;
    }
    Object.assign(m.uniforms.t!, { value: t });
    m.uniforms.day!.value = evening ? 0 : 1;
    m.uniforms.calm!.value = Number(calm.matches);
    m.uniforms.high!.value = size.height;
    soft.uniforms.power!.value = 0.16 * Math.min(1, t / 1.5) * Math.min(1, (GAP * BURSTS + LIFE - t) / 3);
  });
  return (
    <>
      <points ref={points} geometry={g} material={m} frustumCulled={false} renderOrder={8} />
      <mesh ref={grass} geometry={floor} material={soft} position={[garden.x, 0.25, garden.z]} renderOrder={6} />
    </>
  );
}

export function Powers() {
  const woods = useStore((s) => s.woods);
  return woods ? <InTheWoods /> : <Fireworks />;
}
