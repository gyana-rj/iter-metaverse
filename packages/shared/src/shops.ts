import type { Solid } from './campusLayout.ts';

/**
 * ESTIMATES: where the four shops stand is a guess, on free lawn beside the footpath north of the Cafeteria.
 * To move one, change its x, z and yaw here: the model, its walls, the map label and fast travel all follow.
 * x and z are the middle of the shop front on the ground, and yaw is the way it faces.
 */
export const SHOPS = [
  { id: 'momos', name: 'MAMAN MOMOS', x: 123.16, z: 9.33, yaw: -0.4534, w: 3, d: 2.2 },
  { id: 'dahi', name: 'DAHI', x: 119.56, z: 7.58, yaw: -0.4534, w: 3.8, d: 3 },
  { id: 'books', name: 'BOOK ISLAND', x: 115.87, z: 5.79, yaw: -0.4534, w: 3.6, d: 3.2 },
  { id: 'gayatri', name: 'GAYATRI', x: 125.75, z: 17.38, yaw: -1.7137, w: 3.8, d: 3 },
] as const;
export type Shop = (typeof SHOPS)[number];
export type ShopId = Shop['id'];
export const shopOf = (id: ShopId) => SHOPS.find((s) => s.id === id)!;

type Place = Pick<Shop, 'x' | 'z' | 'yaw'>;
/** In front of a shop: `u` to the right of someone looking at it, `out` metres away from its front. Inside, `out` is negative. */
export const toShop = (s: Place, x: number, z: number) => { const dx = x - s.x, dz = z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw); return { u: c * dx - n * dz, out: n * dx + c * dz }; };
export const fromShop = (s: Place, u: number, out: number) => { const c = Math.cos(s.yaw), n = Math.sin(s.yaw); return { x: s.x + c * u + n * out, z: s.z - n * u + c * out }; };

/** What is solid in each shop, as [u0, out0, u1, out1, height]. Must match assets/blender/shops.py. */
export const SHOP_SOLIDS: Record<ShopId, readonly Solid[]> = {
  momos: [[-1.5, -2.2, 1.5, -0.25, 2.3], [-1.98, -0.35, -1.52, 0.1, 1.1]],
  dahi: [[-1.9, -3, 1.9, -0.1, 2.6]],
  books: [[-1.85, -3.2, 1.85, -0.1, 2.9]],
  gayatri: [[-1.9, -3, 1.9, -0.1, 2.9]],
};
export const nearShop = (s: Shop, x: number, z: number) => Math.abs(x - s.x) < 7 && Math.abs(z - s.z) < 7;
