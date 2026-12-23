import { BOUNDS, BUILDINGS, PROJECTION, type Building, type Vec2 } from '@iter/shared';
import { MapControls, OrthographicCamera } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Ground } from '../world/Ground.tsx';
import { FLOOR } from '../world/facades.ts';
import { toShape } from '../world/geo.ts';
import { makeLabel } from '../world/labels.ts';

interface Edit { dx: number; dz: number; turn: number; levels: number }
type Edits = Record<string, Edit>;
const COLORS: Record<Building['kind'], string> = { academic: '#d9c7a3', library: '#c9b07c', cafeteria: '#e0a83c', hostel: '#a9a1b8', ladies: '#d99ab4' };
const start = (b: Building): Edit => ({ dx: 0, dz: 0, turn: 0, levels: b.levels });
const centre = (b: Building): Vec2 => [(b.bounds[0] + b.bounds[2]) / 2, (b.bounds[1] + b.bounds[3]) / 2];
const changed = (b: Building, e?: Edit) => !!e && (e.dx !== 0 || e.dz !== 0 || e.turn % 360 !== 0 || e.levels !== b.levels);

/** The polygon after an edit; corner order is kept, so facade details stay on the same walls. */
function moved(b: Building, e: Edit): Vec2[] {
  const [cx, cz] = centre(b), a = THREE.MathUtils.degToRad(e.turn), s = Math.sin(a), c = Math.cos(a);
  return b.polygon.map(([x, z]) => [cx + e.dx + (x - cx) * c + (z - cz) * s, cz + e.dz - (x - cx) * s + (z - cz) * c]);
}
const lngLat = ([x, z]: Vec2) => [
  PROJECTION.lng + x / (111320 * Math.cos((PROJECTION.lat * Math.PI) / 180) * PROJECTION.scale),
  PROJECTION.lat - z / (110574 * PROJECTION.scale),
].map((n) => Number(n.toFixed(8)));

/** The whole overrides file: earlier overrides plus this session's edits. */
function overrideJson(edits: Edits) {
  const features = BUILDINGS.filter((b) => b.overridden || changed(b, edits[b.id])).map((b) => {
    const e = edits[b.id] ?? start(b), ring = moved(b, e).map(lngLat);
    return {
      type: 'Feature',
      properties: { name: b.name, kind: b.kind, style: b.style, levels: e.levels },
      geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] },
    };
  });
  return JSON.stringify({ type: 'FeatureCollection', features }, null, 2);
}

function Block({ b, edit, selected, onSelect }: { b: Building; edit: Edit; selected: boolean; onSelect: () => void }) {
  const [cx, cz] = centre(b), height = edit.levels * FLOOR;
  const geometry = useMemo(() => new THREE.ExtrudeGeometry(toShape(b.polygon.map(([x, z]) => [x - cx, z - cz])), { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2), [b, cx, cz, height]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const text = `${b.label} · ${edit.levels}F`;
  const label = useMemo(() => makeLabel(text, { size: 40 }), [text]);
  useEffect(() => () => label.texture.dispose(), [label]);
  return (
    <group position={[cx + edit.dx, 0, cz + edit.dz]}>
      <mesh geometry={geometry} rotation-y={THREE.MathUtils.degToRad(edit.turn)} onClick={(e) => { e.stopPropagation(); if (e.delta < 4) onSelect(); }}>
        <meshStandardMaterial color={selected ? '#ffb020' : COLORS[b.kind]} emissive={selected ? '#ff8a00' : '#000'} emissiveIntensity={0.35} />
      </mesh>
      <sprite position-y={60} scale={[5 * label.aspect, 5, 1]} raycast={() => null}><spriteMaterial map={label.texture} depthTest={false} /></sprite>
    </group>
  );
}

export default function LayoutEditor() {
  const [edits, setEdits] = useState<Edits>({});
  const [id, setId] = useState<string>();
  const [note, setNote] = useState('');
  const [manual, setManual] = useState('');
  const picked = BUILDINGS.find((b) => b.id === id);

  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (!picked || ev.metaKey || ev.ctrlKey || ev.altKey || document.activeElement?.tagName === 'TEXTAREA') return;
      if (ev.code === 'Escape') return setId(undefined);
      const step = ev.shiftKey ? 5 : 0.5, turn = ev.shiftKey ? 15 : 1;
      const change: Record<string, (e: Edit) => Edit> = {
        ArrowLeft: (e) => ({ ...e, dx: e.dx - step }), ArrowRight: (e) => ({ ...e, dx: e.dx + step }),
        ArrowUp: (e) => ({ ...e, dz: e.dz - step }), ArrowDown: (e) => ({ ...e, dz: e.dz + step }),
        KeyQ: (e) => ({ ...e, turn: e.turn + turn }), KeyE: (e) => ({ ...e, turn: e.turn - turn }),
        BracketLeft: (e) => ({ ...e, levels: Math.max(1, e.levels - 1) }), BracketRight: (e) => ({ ...e, levels: Math.min(20, e.levels + 1) }),
        KeyR: () => start(picked),
      };
      const apply = change[ev.code];
      if (!apply) return;
      ev.preventDefault();
      setNote('');
      setEdits((all) => ({ ...all, [picked.id]: apply(all[picked.id] ?? start(picked)) }));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [picked]);

  const count = BUILDINGS.filter((b) => changed(b, edits[b.id])).length;
  const copy = async () => {
    const json = overrideJson(edits);
    try {
      await navigator.clipboard.writeText(json);
      setManual('');
      setNote('Copied. Paste it over packages/shared/data/campus-overrides.geojson, then run pnpm map:convert.');
    } catch {
      setManual(json); // no clipboard access on plain-http network addresses
      setNote('The browser blocked the clipboard. Copy the text below instead.');
    }
  };
  const e = picked && (edits[picked.id] ?? start(picked)), at = picked && centre(picked);
  const mid: Vec2 = [(BOUNDS[0] + BOUNDS[2]) / 2, (BOUNDS[1] + BOUNDS[3]) / 2];
  return (
    <main className="relative h-full">
      <Canvas onPointerMissed={() => setId(undefined)}>
        <OrthographicCamera makeDefault position={[mid[0], 200, mid[1]]} zoom={(innerHeight * 0.95) / (BOUNDS[3] - BOUNDS[1])} near={1} far={400} />
        {/* Looking straight down has no natural heading, so pin north to the top. */}
        <MapControls enableRotate={false} minAzimuthAngle={0} maxAzimuthAngle={0} maxPolarAngle={0} target={[mid[0], 0, mid[1]]} />
        <hemisphereLight args={['#ffffff', '#b0a890', 2.2]} />
        <directionalLight position={[60, 120, -40]} intensity={1.2} />
        <Ground />
        {BUILDINGS.map((b) => <Block key={b.id} b={b} edit={edits[b.id] ?? start(b)} selected={b.id === id} onSelect={() => setId(b.id)} />)}
      </Canvas>
      <aside className="glass absolute top-3 left-3 w-80 rounded-xl p-4 text-sm">
        <h1 className="text-lg font-semibold">Layout editor</h1>
        {picked && e && at ? (
          <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-y-0.5 tabular-nums">
            <dt>Building</dt><dd className="font-semibold">{picked.label}</dd>
            <dt>x, z</dt><dd>{(at[0] + e.dx).toFixed(1)}, {(at[1] + e.dz).toFixed(1)}</dd>
            <dt>Rotation</dt><dd>{e.turn}° from original</dd>
            <dt>Floors</dt><dd>{e.levels}</dd>
          </dl>
        ) : <p className="mt-2">Click a building to select it. Drag to pan, scroll to zoom.</p>}
        <p className="mt-3 text-xs opacity-80">Arrows move 0.5 m (Shift 5 m). Q and E rotate 1° (Shift 15°). [ and ] change floors. R resets. Esc deselects.</p>
        <button className="btn-main mt-3 w-full" onClick={copy}>Copy Override JSON</button>
        <p className="mt-2 text-xs" role="status">{note || `${count} building${count === 1 ? '' : 's'} changed`}</p>
        {manual && <textarea aria-label="Override JSON" readOnly className="field mt-2 h-32 text-xs" value={manual} onFocus={(ev) => ev.target.select()} />}
      </aside>
    </main>
  );
}
