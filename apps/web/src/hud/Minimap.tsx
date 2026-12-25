import { AREAS, BOUNDS, BUILDINGS, NOTICEBOARD, ROADS, SHOPS, TRAVEL, type Vec2 } from '@iter/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { me, remotes, send } from '../net.ts';
import { get, useStore } from '../store.ts';
import { OsmCredit } from './JoinModal.tsx';
import { usePanel } from './usePanel.ts';

const K = 3; // static layer pixels per metre
const [X0, Z0, X1, Z1] = BOUNDS;
const FILL = { academic: '#d9c7a3', library: '#c9b07c', cafeteria: '#e0a83c', hostel: '#a9a1b8', ladies: '#d99ab4' };

const BY_ROW = [...SHOPS].sort((a, b) => a.z - b.z);

function staticLayer() {
  const el = document.createElement('canvas');
  el.width = (X1 - X0) * K;
  el.height = (Z1 - Z0) * K;
  const c = el.getContext('2d')!;
  c.fillStyle = '#5f7c45';
  c.fillRect(0, 0, el.width, el.height);
  c.scale(K, K);
  c.translate(-X0, -Z0);
  const trace = (p: readonly Vec2[]) => { c.beginPath(); p.forEach(([x, z]) => c.lineTo(x, z)); };
  for (const a of AREAS) {
    trace(a.polygon);
    c.fillStyle = { garden: '#86b257', basketball: '#4ec29b', futsal: '#2f8f4e', cricket: '#c6a785' }[a.kind];
    c.fill();
  }
  c.lineJoin = c.lineCap = 'round';
  for (const r of ROADS) {
    trace(r.points);
    c.lineWidth = r.width;
    c.strokeStyle = r.kind === 'road' ? '#dad7d0' : '#c4a97e';
    c.stroke();
  }
  c.lineWidth = 0.6;
  c.strokeStyle = '#14213a';
  for (const b of BUILDINGS) {
    trace(b.polygon);
    c.closePath();
    c.fillStyle = FILL[b.kind];
    c.fill();
    c.stroke();
  }
  return el;
}

export function Minimap() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const base = useMemo(staticLayer, []);
  const [full, setFull] = useState(false);
  const touch = useStore((s) => s.touch), woods = useStore((s) => s.woods);
  const [open, setOpen] = usePanel('travel');
  const W = full ? 210 : touch ? 120 : 208, H = full ? Math.round((W * (Z1 - Z0)) / (X1 - X0)) : touch ? 120 : 170;

  useEffect(() => {
    if (woods) return; // the campus map is no use there
    const dpr = Math.min(2, devicePixelRatio), el = canvas.current!, c = el.getContext('2d')!;
    el.width = W * dpr;
    el.height = H * dpr;
    const s = full ? W / (X1 - X0) : 1.35;
    const draw = () => {
      const ox = full ? 0 : W / 2 - (me.x - X0) * s, oz = full ? 0 : H / 2 - (me.z - Z0) * s;
      const px = (x: number) => ox + (x - X0) * s, pz = (z: number) => oz + (z - Z0) * s;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.fillStyle = '#46603a';
      c.fillRect(0, 0, W, H);
      c.drawImage(base, ox, oz, (X1 - X0) * s, (Z1 - Z0) * s);
      const dot = (x: number, z: number, r: number, fill: string) => {
        c.beginPath();
        c.arc(px(x), pz(z), r, 0, 7);
        c.fillStyle = fill;
        c.fill();
        c.strokeStyle = '#14213a';
        c.lineWidth = 1;
        c.stroke();
      };
      c.font = '600 9px sans-serif';
      c.textAlign = 'center';
      for (const b of BUILDINGS) {
        if (full && b.label.length > 9) continue;
        const x = px((b.bounds[0] + b.bounds[2]) / 2), z = pz((b.bounds[1] + b.bounds[3]) / 2) + 3;
        const text = b.label.replace('-BLOCK', '').replace(' BLOCK', '');
        c.strokeStyle = 'rgba(255,250,240,0.85)';
        c.lineWidth = 2.5;
        c.strokeText(text, x, z);
        c.fillStyle = '#14213a';
        c.fillText(text, x, z);
      }
      for (const [i, q] of BY_ROW.entries()) {
        const x = px(SHOPS[0].x), z = pz(BY_ROW[0]!.z) + i * 9 - 9; // the names stand under each other, or they would overlap
        dot(q.x, q.z, 3, '#c94f86');
        if (full) continue;
        c.textAlign = 'left';
        c.font = '600 8px sans-serif';
        c.strokeStyle = 'rgba(255,250,240,0.85)';
        c.lineWidth = 2.5;
        c.strokeText(q.name, x + 9, z + 3);
        c.fillStyle = '#7a1f4c';
        c.fillText(q.name, x + 9, z + 3);
      }
      dot(NOTICEBOARD.x, NOTICEBOARD.z, 3, '#b4492f');
      for (const r of get().rush.relics) dot(r.x, r.z, 3.5, '#ffd23f');
      for (const p of get().players) {
        const r = remotes.get(p.id);
        if (r && !p.woods) dot(r.x, r.z, 3.5, p.color);
      }
      c.save();
      c.translate(px(me.x), pz(me.z));
      c.rotate(Math.PI - me.yaw);
      c.beginPath();
      c.moveTo(0, -8);
      c.lineTo(5.5, 6);
      c.lineTo(0, 3);
      c.lineTo(-5.5, 6);
      c.closePath();
      c.fillStyle = '#fff';
      c.fill();
      c.strokeStyle = '#b4291f';
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    };
    draw();
    const t = setInterval(draw, 100);
    return () => clearInterval(t);
  }, [W, H, full, base, woods]);

  const go = (zoneId: string) => {
    send({ t: 'teleport', zoneId });
    if (touch) setOpen(false);
  };
  const counts: Partial<Record<string, number>> = useStore((s) => s.counts);
  const travel = TRAVEL, groups = ['BH', 'LH'].map((name) => ({ name, list: travel.filter((z) => z.label.startsWith(`${name}-`)) }));
  return (
    <section aria-label="Campus map" data-corner className={`glass absolute top-3 right-3 ${touch ? 'max-h-[calc(100%-11.75rem)] short:max-h-[calc(100%-1.5rem)]' : 'max-h-[calc(100%-1.5rem)]'} overflow-y-auto rounded-xl p-2 text-xs ${touch && (open || full) ? 'z-20' : 'z-10'}`} style={{ width: W + 18 }}>
      {!woods && <button className="block cursor-pointer" onClick={() => setFull(!full)} aria-label={full ? 'Zoom map in' : 'Show whole campus'}>
        <canvas ref={canvas} className="rounded-lg" style={{ width: W, height: H }} />
      </button>}
      {woods && <button className="btn-main w-full !px-2 !py-1.5" onClick={() => go('back-gate')}>Leave the woods</button>}
      <button className={touch ? 'mt-1.5 flex w-full cursor-pointer justify-between px-1 py-1' : 'btn mt-1.5 flex w-full justify-between !px-2 !py-1'} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>Fast travel</span><span>{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="mt-1 space-y-1.5">
          <div className="flex flex-wrap gap-1">
            {travel.filter((z) => !groups.some((g) => g.list.includes(z))).map((z) => (
              <button key={z.id} className="btn !rounded-full !px-2.5 !py-1" onClick={() => go(z.id)}>
                {z.label.replace(/\w+/g, (w) => (w === 'OYO' ? w : w[0] + w.slice(1).toLowerCase()))}{!!counts[z.id] && <b className="ml-1 text-marigold">{counts[z.id]} playing</b>}
              </button>
            ))}
          </div>
          {groups.map(({ name, list }) => <div key={name} className="flex flex-wrap items-center gap-1">
            <span className="px-1">{name}</span>
            {list.map((z) => <button key={z.id} className="btn !rounded-full !px-2.5 !py-1" onClick={() => go(z.id)} aria-label={z.label}>{z.id.slice(3)}</button>)}
          </div>)}
        </div>
      )}
      {!woods && <p className="mt-1.5 px-1 text-[10px] leading-tight"><OsmCredit /></p>}
    </section>
  );
}
