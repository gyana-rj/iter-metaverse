import { type IceRow, type ItemId, REACH, SHOPS, type ServerMessage, type ShopId, atCounter, isOpen, itemOf } from '@iter/shared';
import { useEffect, useState } from 'react';
import { sfx } from '../audio.ts';
import { campusNow } from '../clock.ts';
import { angleDelta, bodyOf, me, remotes, send } from '../net.ts';
import { type Action, get, set, toast } from '../store.ts';

export const shopHere = (): ShopId | undefined => SHOPS.find((s) => atCounter(s.id, me.x, me.z))?.id;
const PAPERS: readonly ItemId[] = ['print-id', 'print-fee', 'print-photo'];

/** Blocks of ice as last heard, and where they are drawn. */
export interface Slab { x: number; z: number; yaw: number; until: number; by: number; to: { x: number; z: number; yaw: number } }
export const slabs = new Map<number, Slab>();
export function heardIce(rows: IceRow[]) {
  const now = performance.now(), left = new Set(rows.map((r) => r[0]));
  for (const id of slabs.keys()) if (!left.has(id)) slabs.delete(id);
  for (const [id, x, z, yaw, ms, by] of rows) {
    const s = slabs.get(id) ?? { x, z, yaw, until: 0, by: 0, to: { x, z, yaw } };
    if (Math.hypot(x - s.x, z - s.z) > 4 || (s.by && !by)) Object.assign(s, { x, z, yaw });
    slabs.set(id, Object.assign(s, { until: now + ms, by, to: { x, z, yaw } }));
  }
}
/** Slides what is drawn towards what was heard. */
export function slide(dt: number) {
  const k = 1 - Math.exp(-11 * dt);
  for (const s of slabs.values()) { s.x += (s.to.x - s.x) * k; s.z += (s.to.z - s.z) * k; s.yaw += angleDelta(s.yaw, s.to.yaw) * k; }
}

export function heardGoods({ id, goods }: Extract<ServerMessage, { t: 'goods' }>) {
  const b = bodyOf(id), s = get(), had = b?.goods;
  if (b) b.goods = goods ?? undefined;
  set({ players: s.players.map((p) => { if (p.id !== id) return p; const { goods: _, ...rest } = p; return goods ? { ...rest, goods } : rest; }) });
  if (id === s.myId && goods && goods.item !== had?.item) sfx.pickup();
}
export function heardBite({ id, item }: Extract<ServerMessage, { t: 'bite' }>) {
  const b = bodyOf(id);
  if (b) b.bite = { at: performance.now(), item };
}
export function heardCounter({ shop, line, ms }: Extract<ServerMessage, { t: 'counter' }>) {
  const s = get(), mine = line.some(([id]) => id === s.myId);
  set({ counters: { ...s.counters, [shop]: { line, ready: performance.now() + ms } }, ...(mine && s.modal === 'shop' && { modal: 'none' as const }) });
}

/** The nearest friend with a plate I can take a momo from. */
function plateNear(): number | undefined {
  let best = REACH - 0.2, who: number | undefined;
  for (const [id, r] of remotes) {
    const d = Math.hypot(r.x - me.x, r.z - me.z);
    if (r.goods?.left && r.goods.item !== 'cubes' && d < best) { best = d; who = id; }
  }
  return who;
}
export function takeOne() { const id = plateNear(); if (id !== undefined) send({ t: 'take', id }); }

/** What can be done with the shops where I stand, and with what I hold. */
export function shopActions(): Action[] {
  const s = get(), g = me.goods, kind = g && itemOf(g.item).kind, list: Action[] = [];
  if (s.woods || me.riding) return list;
  if (kind === 'block') return ['ice-down'];
  if (kind === 'food') list.push('bite');
  else if (shopHere() && !SHOPS.some((q) => s.counters[q.id]?.line.some(([id]) => id === s.myId))) list.push('shop');
  if (plateNear() !== undefined) list.push('take');
  if (g && PAPERS.includes(g.item)) list.push('read');
  if (kind) list.push('away');
  return list;
}

/** Whether a shop is open now, looked up once a second. */
export function useOpen(id: ShopId): boolean {
  const look = () => { const now = campusNow(); return now !== undefined && isOpen(id, now); }, [open, setOpen] = useState(look);
  useEffect(() => { const t = setInterval(() => setOpen(look()), 1000); return () => clearInterval(t); }, [id]);
  return open;
}

const PRINT = 'iter-print';
/** My printed camp photo, kept small and only on this device. */
export function printed(): string | null { try { return localStorage.getItem(PRINT); } catch { return null; } }
export function keepPrint() {
  const from = get().photo?.named;
  if (!from) return;
  const img = new Image();
  img.onload = () => {
    const c = Object.assign(document.createElement('canvas'), { width: 640, height: 360 });
    c.getContext('2d')!.drawImage(img, 0, 0, 640, 360);
    try { localStorage.setItem(PRINT, c.toDataURL('image/jpeg', 0.8)); } catch { toast('This device has no room to keep the photo'); }
  };
  img.src = from;
}
