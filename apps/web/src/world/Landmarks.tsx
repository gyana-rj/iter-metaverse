import { BACK_GATE, GARDEN, GATE, SCOOTER_BAY, type Vec2 } from '@iter/shared';
import { Suspense, useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../store.ts';
import { Sign } from './Buildings.tsx';
import { box, merge, onWall, tint } from './geo.ts';
import { HeroGate, ModelBoundary } from './HeroGate.tsx';
import { canvasTexture } from './labels.ts';

/** Square tapered prism standing on y = 0, with flat-shaded faces. */
function taper(bottom: number, top: number, h: number) {
  const g = new THREE.CylinderGeometry((top / 2) * Math.SQRT2, (bottom / 2) * Math.SQRT2, h, 4).rotateY(Math.PI / 4).translate(0, h / 2, 0).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/** The concrete blade on a tower face: wide at the foot, a point at the top, standing proud of the glass. */
function blade(base: number, h: number, yaw: number) {
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const up = p.getY(i) + 0.5;
    p.setXYZ(i, p.getX(i) * 2 * (base * 0.34 * (1 - up) + 0.2 * up), up * h, p.getZ(i) > 0 ? base * (0.47 - 0.17 * up) + 0.45 : 0);
  }
  g.computeVertexNormals();
  return g.rotateY(yaw);
}

function panels(base: string, line: string, cols: number, rows: number) {
  return canvasTexture(256, 512, (c) => {
    c.fillStyle = base;
    c.fillRect(0, 0, 256, 512);
    c.strokeStyle = line;
    c.lineWidth = 3;
    for (let i = 0; i <= cols; i++) c.strokeRect((i * 256) / cols, -5, 0.1, 522);
    for (let j = 0; j <= rows; j++) c.strokeRect(-5, (j * 512) / rows, 266, 0.1);
  });
}

/** Arch and tower made in code: shown while the Blender model loads, or if it cannot. */
function SimpleGate() {
  const evening = useStore((s) => s.evening);
  const g = useMemo(() => {
    const { opening, pillar, depth, height, tower } = GATE, half = opening / 2, h = tower.height, base = tower.base;
    const tx = tower.x - GATE.x; // tower position relative to the arch
    const span = opening + pillar * 2;
    const fins = [-1, 1].flatMap((i) => [-1, 1].map((j) =>
      new THREE.BoxGeometry(0.8, h + 0.4, 0.8).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, (-i * base * 0.17) / h, 0, (-j * base * 0.17) / h, 0))
        .translate(tx + i * base * 0.4, h / 2 + 0.2, j * base * 0.4)));
    return {
      dark: merge([
        ...[-1, 1].map((s) => box(pillar, height, depth, s * (half + pillar / 2), height / 2, 0)),
        box(span + 1.4, 1.9, depth + 0.5, 0, height + 0.5, 0),
        box(Math.abs(tx) - half, 1, 1.4, (tx - half - pillar) / 2, height - 0.6, 0), // link beam to the tower
      ]),
      roof: new THREE.CylinderGeometry(depth / 2 + 0.3, depth / 2 + 0.3, span + 1.4, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI).scale(1, 0.55, 1).translate(0, height + 1.45, 0),
      glass: taper(base * 0.94, base * 0.6, h).translate(tx, 0, 0),
      concrete: merge([...[0, 1, 2, 3].map((q) => blade(base, h + 0.3, (q * Math.PI) / 2).translate(tx, 0, 0)), ...fins]),
      cap: taper(base * 0.55, base * 0.86, 2).translate(tx, h + 0.4, 0),
      lid: merge([taper(base * 1.08, base * 0.3, 1.1).translate(tx, h + 2.4, 0), box(1, 0.8, 1, tx, h + 3.8, 0)]),
      panel: panels('#d8c6a2', '#a8946c', 4, 12),
      blue: panels('#1f5b98', '#0f2d50', 5, 12),
    };
  }, []);
  return (
    <>
      <mesh geometry={g.dark} castShadow receiveShadow><meshStandardMaterial color="#5d5953" roughness={0.85} /></mesh>
      <mesh geometry={g.roof} castShadow><meshStandardMaterial color="#ece8dd" roughness={0.6} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={g.glass} castShadow><meshStandardMaterial map={g.blue} emissiveMap={g.blue} emissive="#7db8ff" emissiveIntensity={evening ? 0.9 : 0} roughness={0.08} metalness={0.8} /></mesh>
      <mesh geometry={g.concrete} castShadow receiveShadow><meshStandardMaterial map={g.panel} roughness={0.9} /></mesh>
      <mesh geometry={g.cap} castShadow><meshStandardMaterial color="#7a3328" roughness={0.8} /></mesh>
      <mesh geometry={g.lid} castShadow><meshStandardMaterial color="#d9cdb4" roughness={0.8} /></mesh>
      <GateSigns y={GATE.height + 0.55} z={GATE.depth / 2 + 0.27} height={1.5} />
    </>
  );
}

const GateSigns = ({ y, z, height }: { y: number; z: number; height: number }) =>
  [1, -1].map((s) => <Sign key={s} text={GATE.sign} bg="#45413d" x={0} y={y} z={s * z} yaw={s > 0 ? 0 : Math.PI} width={GATE.opening + GATE.pillar * 2 + 0.8} height={height} />);

export function Gate() {
  const evening = useStore((s) => s.evening);
  const g = useMemo(() => ({
    yellow: merge(GATE.barricades.flatMap(([x, z]) => {
      const bx = x - GATE.x, bz = z - GATE.z;
      return [box(2.2, 0.08, 0.08, bx, 1.35, bz), box(2.2, 0.08, 0.08, bx, 0.3, bz), box(1.9, 0.6, 0.06, bx, 0.85, bz), ...[-1, 1].flatMap((s) => [box(0.08, 1.35, 0.08, bx + s * 1.06, 0.68, bz), box(0.1, 0.08, 0.8, bx + s * 1.06, 0.08, bz)])];
    })),
    booths: merge(GATE.booths.flatMap(([x, z]) => [box(2.2, 1.1, 2.2, x - GATE.x, 0.55, z - GATE.z), box(2.2, 0.35, 2.2, x - GATE.x, 2.45, z - GATE.z), box(2.8, 0.16, 2.8, x - GATE.x, 2.7, z - GATE.z)])),
    boothGlass: merge(GATE.booths.map(([x, z]) => box(2, 1.3, 2, x - GATE.x, 1.7, z - GATE.z))),
  }), []);
  const simple = <SimpleGate />;
  return (
    <group position={[GATE.x, 0, GATE.z]}>
      <ModelBoundary fallback={simple}>
        <Suspense fallback={simple}>
          <HeroGate />
          {/* 3 cm in front of the flat plates on the beam. */}
          <GateSigns y={7.38} z={1.94} height={1.3} />
        </Suspense>
      </ModelBoundary>
      <mesh geometry={g.yellow} castShadow><meshStandardMaterial color="#f0b81f" roughness={0.6} /></mesh>
      <mesh geometry={g.booths} castShadow receiveShadow><meshStandardMaterial color="#e3d8c0" roughness={0.9} /></mesh>
      <mesh geometry={g.boothGlass}><meshStandardMaterial color="#5d8fb8" emissive="#ffd08a" emissiveIntensity={evening ? 0.7 : 0} roughness={0.2} /></mesh>
      {GATE.barricades.map(([x, z]: Vec2) => <Sign key={x} text="STOP" bg="#b4291f" x={x - GATE.x} y={0.85} z={z - GATE.z - 0.05} yaw={Math.PI} width={1.6} height={0.5} />)}
    </group>
  );
}

export function Garden() {
  const { statue, pylon } = GARDEN;
  const g = useMemo(() => {
    const slabs = [...GARDEN.terraces, ...GARDEN.platforms], parts: THREE.BufferGeometry[] = [];
    const add = (color: string, geo: THREE.BufferGeometry) => parts.push(tint(geo, color));
    const hedge = (r: number, x: number, y: number, z: number, color = '#64793c') => add(color, new THREE.IcosahedronGeometry(r, 1).scale(1, 0.75, 1).translate(x, y, z));
    for (const s of slabs) {
      add('#bfb9ac', box(s.w, 0.14, s.d, s.x, s.h - 0.07, s.z));
      add('#585c60', box(s.w - 0.3, s.h - 0.14, s.d - 0.3, s.x, (s.h - 0.14) / 2, s.z)); // recessed toe-kick
    }
    for (const p of GARDEN.platforms) add('#6b4a35', new THREE.CylinderGeometry(0.75, 0.75, 0.06, 16).translate(p.x, p.h + 0.02, p.z));
    // Clipped hedges in brick planters along the E-Block side.
    for (let i = 0; i < 4; i++) {
      const x = 37 + i * 1.6, z = 77.8 + i * 0.1;
      add('#a65a42', box(1, 0.45, 2.2, x, 0.22, z));
      hedge(0.62, x, 0.75, z - 0.6);
      hedge(0.62, x, 0.75, z + 0.5);
      hedge(0.34, x, 1.3, z + 0.5);
    }
    for (const [x, z] of [[55.5, 73.4], [68.2, 72.2], [72, 77], [61, 85.5], [45, 65.6]] as const) { hedge(0.7, x, 0.4, z); hedge(0.45, x + 0.8, 0.35, z + 0.3, '#b0586e'); }
    // Memorial: a red sandstone slab with a round window, on a stepped plinth.
    add('#bfb9ac', box(statue.w, 0.3, statue.d, statue.x, 0.15, statue.z));
    add('#b9a48e', box(statue.w - 0.4, 0.3, statue.d - 0.4, statue.x, 0.45, statue.z));
    const slab = new THREE.Shape([[-0.85, 0], [0.85, 0], [0.85, 2.5], [0.5, 3.2], [-0.5, 3.2], [-0.85, 2.5]].map(([x, y]) => new THREE.Vector2(x, y)));
    slab.holes.push(new THREE.Path().absarc(0, 2.1, 0.5, 0, Math.PI * 2, true));
    add('#a65a42', new THREE.ExtrudeGeometry(slab, { depth: 0.4, bevelEnabled: false }).translate(statue.x, 0.6, statue.z - 0.2));
    add('#d8b04a', new THREE.TorusGeometry(0.5, 0.05, 6, 24).translate(statue.x, 2.7, statue.z));
    add('#0e3e8a', box(pylon.w, pylon.h, pylon.d, pylon.x, pylon.h / 2, pylon.z));
    return { parts: merge(parts), emblem: emblem() };
  }, [statue, pylon]);
  return (
    <group>
      <mesh geometry={g.parts} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.95} /></mesh>
      {[1, -1].map((s) => (
        <mesh key={s} position={[pylon.x + s * (pylon.w / 2 + 0.02), pylon.h / 2, pylon.z]} rotation-y={(s * Math.PI) / 2}>
          <planeGeometry args={[pylon.d, pylon.h]} />
          <meshBasicMaterial map={g.emblem} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Blue university pylon with a round badge at the top. */
function emblem() {
  return canvasTexture(192, 512, (c) => {
    c.fillStyle = '#0e3e8a';
    c.fillRect(0, 0, 192, 512);
    for (const [r, color] of [[66, '#ffffff'], [60, '#c4327a'], [42, '#ffffff'], [38, '#4fa83c']] as const) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(96, 90, r, 0, 7);
      c.fill();
    }
    c.fillStyle = '#e8c04a';
    c.beginPath();
    c.moveTo(96, 62); c.lineTo(122, 108); c.lineTo(70, 108);
    c.fill();
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.font = '700 44px sans-serif';
    c.fillText('SOA', 96, 214);
    c.font = '600 26px sans-serif';
    c.fillText('ITER', 96, 252);
  });
}

/** Closed gate at the end of the Cafeteria road, and the green electric scooter stand beside it. */
export function BackGate() {
  const parts = useMemo(() => {
    const out: THREE.BufferGeometry[] = [], { opening, pillar, height } = BACK_GATE, bay = SCOOTER_BAY;
    const gate = (color: string, w: number, h: number, d: number, x: number, y: number, z: number) => out.push(tint(onWall(box(w, h, d, x, y, z), BACK_GATE), color));
    for (const s of [-1, 1]) gate('#ddd4be', pillar, height, 0.8, (s * (opening + pillar)) / 2, height / 2, 0);
    gate('#ddd4be', opening + pillar * 2 + 0.8, 0.6, 1, 0, height, 0);
    for (let i = 0; i < 9; i++) gate('#d2c8b0', 0.2, 0.3, 3, (i / 8 - 0.5) * opening, height + 0.45, 0);
    for (const s of [-1, 1]) for (let y = 0.3; y < 3; y += 0.32) gate('#d8d2ba', opening / 2 - 0.1, 0.22, 0.08, (s * opening) / 4, y, 0);
    for (const x of [-opening / 2 + 0.1, -0.08, 0.08, opening / 2 - 0.1]) gate('#8e8874', 0.1, 3, 0.12, x, 1.5, 0);
    const shed = (color: string, g: THREE.BufferGeometry) => out.push(tint(onWall(g, bay), color));
    for (const x of [-1, 0, 1]) for (const z of [-1, 1]) shed('#3a943c', box(0.14, 2.6, 0.14, (x * bay.w) / 2, 1.3, (z * bay.d) / 2));
    for (const z of [-1, 1]) shed('#3a943c', box(bay.w, 0.12, 0.12, 0, 2.6, (z * bay.d) / 2));
    shed('#b8b0a1', box(bay.w + 0.6, 0.08, bay.d + 0.8).rotateX(0.07).translate(0, 2.8, 0));
    for (const z of [-1, 1]) shed('#aca493', box(bay.w + 0.6, 0.5, 0.05, 0, 2.55, (z * (bay.d + 0.8)) / 2));
    return merge(out);
  }, []);
  const sin = Math.sin(BACK_GATE.yaw), cos = Math.cos(BACK_GATE.yaw);
  return (
    <group>
      <mesh geometry={parts} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.8} /></mesh>
      <Sign text="BACK GATE" bg="#1a55a8" x={BACK_GATE.x + sin * 0.55} y={BACK_GATE.height} z={BACK_GATE.z + cos * 0.55} yaw={BACK_GATE.yaw} width={4} height={0.55} />
      <Sign text="EV SCOOTERS" bg="#2c7a35" x={SCOOTER_BAY.x} y={2.55} z={SCOOTER_BAY.z + SCOOTER_BAY.d / 2 + 0.45} yaw={0} width={3} height={0.45} />
    </group>
  );
}
