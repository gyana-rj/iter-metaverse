import { NOTICEBOARD } from '@iter/shared';
import { useEffect, useMemo } from 'react';
import type * as THREE from 'three';
import { useStore } from '../store.ts';
import { Sign } from '../world/Buildings.tsx';
import { box, merge } from '../world/geo.ts';
import { canvasTexture } from '../world/labels.ts';

const PAPER = ['#fffaf0', '#ffe9a8', '#d7ecd9', '#f7d5cb'];

/** Two-sided stand with a roof. Shared by the noticeboard and the leaderboard. */
export function Kiosk({ at, title, bg, map }: { at: { x: number; z: number }; title: string; bg: string; map: THREE.Texture }) {
  const evening = useStore((s) => s.evening);
  const frame = useMemo(() => merge([box(0.16, 2.6, 0.16, -1.45, 1.3), box(0.16, 2.6, 0.16, 1.45, 1.3), box(3.4, 0.14, 1, 0, 2.68), box(3, 1.6, 0.1, 0, 1.5)]), []);
  return (
    <group position={[at.x, 0, at.z]}>
      <mesh geometry={frame} castShadow><meshStandardMaterial color="#5a4030" roughness={0.9} /></mesh>
      {[0, Math.PI].map((yaw) => (
        <mesh key={yaw} rotation-y={yaw} position={[0, 1.5, yaw ? -0.06 : 0.06]}>
          <planeGeometry args={[2.8, 1.46]} />
          <meshStandardMaterial key={map.uuid} map={map} emissiveMap={map} emissive="#fff" emissiveIntensity={evening ? 0.5 : 0.1} />
        </mesh>
      ))}
      {[0, Math.PI].map((yaw) => <Sign key={yaw} text={title} x={0} y={3} z={yaw ? -0.2 : 0.2} yaw={yaw} width={3} height={0.42} bg={bg} />)}
    </group>
  );
}

/** Stand whose board shows the four newest notices. */
export function Noticeboard() {
  const notices = useStore((s) => s.notices);
  const board = useMemo(() => canvasTexture(768, 400, (c) => {
    c.fillStyle = '#a8784d';
    c.fillRect(0, 0, 768, 400);
    notices.slice(0, 4).forEach((n, i) => {
      const x = 16 + (i % 2) * 374, y = 14 + Math.floor(i / 2) * 190;
      c.fillStyle = PAPER[i]!;
      c.fillRect(x, y, 362, 180);
      if (n.poster) { c.fillStyle = '#d1261a'; c.fillRect(x, y, 362, 8); c.fillRect(x, y + 172, 362, 8); c.fillRect(x, y, 8, 180); c.fillRect(x + 354, y, 8, 180); }
      c.fillStyle = '#14213a';
      c.font = '600 24px "Avenir Next", "Segoe UI", sans-serif';
      let line = '', row = 0;
      for (const w of n.text.split(' ')) {
        if (c.measureText(`${line} ${w}`).width > 335 && line) {
          if (row < 4) c.fillText(line, x + 14, y + 34 + row * 28);
          row++;
          line = w;
        } else line = line ? `${line} ${w}` : w;
      }
      if (row < 4) c.fillText(line, x + 14, y + 34 + row * 28, 335);
      c.fillStyle = '#b4492f';
      c.font = '500 20px "Avenir Next", "Segoe UI", sans-serif';
      c.fillText(n.author, x + 14, y + 166, 335);
    });
  }), [notices]);
  useEffect(() => () => board.dispose(), [board]);
  return <Kiosk at={NOTICEBOARD} title="CAMPUS NOTICEBOARD" bg="#b4492f" map={board} />;
}
