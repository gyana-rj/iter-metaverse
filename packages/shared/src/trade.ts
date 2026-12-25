import { isBlocked } from './collision.ts';
import { ROUTE } from './course.ts';
import { inFeeHall } from './hall.ts';
import { lineDistance } from './line.ts';
import { onPitch } from './pitch.ts';
import { type ShopId, shopOf, toShop } from './shops.ts';
import { inWoods } from './woods.ts';

/** Campus Coins are pretend money. Players get these and nothing else: they cannot be bought, traded or cashed out. */
export const DAILY_COINS = 100, CHALLENGE_COINS = 10;
export const PRETEND = 'Campus Coins are pretend money. They cannot be bought, traded or cashed out.';

/** `food` is eaten piece by piece, `keep` stays in your bag for good, `wear` joins your looks, and a block or a poster goes out onto the campus. */
export type GoodsKind = 'food' | 'keep' | 'wear' | 'block' | 'poster';
interface Item { shop: ShopId; label: string; price: number; /** How long it takes to make, in ms. */ ms: number; making: string; kind: GoodsKind; /** Pieces in it. */ left?: number }
export const ITEMS = {
  cubes: { shop: 'dahi', label: 'Cup of ice cubes', price: 10, ms: 2_000, making: 'Filling your cup', kind: 'food', left: 5 },
  block: { shop: 'dahi', label: 'HUGE ice block', price: 40, ms: 2_500, making: 'Lifting your block', kind: 'block' },
  steamed: { shop: 'momos', label: 'Steamed momos', price: 20, ms: 5_000, making: 'Plating your momos', kind: 'food', left: 6 },
  fried: { shop: 'momos', label: 'Fried momos', price: 25, ms: 5_000, making: 'Plating your momos', kind: 'food', left: 6 },
  spicy: { shop: 'momos', label: 'Spicy momos', price: 25, ms: 5_000, making: 'Plating your momos', kind: 'food', left: 6 },
  'print-id': { shop: 'books', label: 'My game ID card', price: 5, ms: 4_000, making: 'Printing', kind: 'keep' },
  'print-fee': { shop: 'books', label: 'My fee receipt', price: 5, ms: 4_000, making: 'Printing', kind: 'keep' },
  'print-photo': { shop: 'books', label: 'Camp group photo', price: 10, ms: 4_000, making: 'Printing', kind: 'keep' },
  notes: { shop: 'books', label: 'Spiral-bound notes', price: 20, ms: 6_000, making: 'Printing and binding', kind: 'keep' },
  pen: { shop: 'gayatri', label: 'Pen', price: 5, ms: 1_200, making: 'Packing', kind: 'keep' },
  notebook: { shop: 'gayatri', label: 'Notebook', price: 15, ms: 1_200, making: 'Packing', kind: 'keep' },
  file: { shop: 'gayatri', label: 'File', price: 10, ms: 1_200, making: 'Packing', kind: 'keep' },
  clip: { shop: 'gayatri', label: 'Hair clip', price: 30, ms: 1_200, making: 'Packing', kind: 'wear' },
  shades: { shop: 'gayatri', label: 'Sunglasses', price: 40, ms: 1_200, making: 'Packing', kind: 'wear' },
  bindi: { shop: 'gayatri', label: 'Bindi', price: 15, ms: 1_200, making: 'Packing', kind: 'wear' },
  poster: { shop: 'gayatri', label: 'Poster for the noticeboard', price: 10, ms: 4_000, making: 'Printing your poster', kind: 'poster' },
} as const satisfies Record<string, Item>;
export type ItemId = keyof typeof ITEMS;
export const ITEM_IDS = Object.keys(ITEMS) as [ItemId, ...ItemId[]];
export const itemOf = (id: ItemId): Item => ITEMS[id];
/** What someone holds; `left` counts the pieces of food. */
export interface Goods { item: ItemId; left?: number }
/** Sent only to its owner. `own` is what they keep or wear. */
export interface Wallet { coins: number; own: ItemId[] }

/** Where a customer can order and be handed things, and how far they may stray while they wait. */
export const atCounter = (id: ShopId, x: number, z: number, slack = 0) => { const s = shopOf(id), { u, out } = toShop(s, x, z); return out > -0.2 && out < 3 + slack && Math.abs(u) < s.w / 2 + 0.6 + slack; };
/** Close enough to take a momo from someone's plate. */
export const REACH = 2.2;

export const MOST_BLOCKS = 6, MELT_MS = 90_000, CARRY_SPEED = 2.2;
/** Half the length of a fresh block. */
export const BLOCK_HALF = 0.55;
/** A block's size as it melts, from 1 to a last sliver. */
export const meltSize = (left: number) => 0.2 + 0.8 * Math.cbrt(Math.max(0, Math.min(1, left / MELT_MS)));
/** `by` carries it, or 0. `left` is in ms. */
export type IceRow = [id: number, x: number, z: number, yaw: number, left: number, by: number];
/** Where ice may never be, with room for all of the block: the futsal pitch, the race route, the fee hall and the woods. */
export const iceBanned = (x: number, z: number) => inWoods(x) || onPitch(x, z, 0.8 + BLOCK_HALF + 0.3) || lineDistance(x, z, ROUTE) < 6.5 || inFeeHall(x, z);
export const iceCanLie = (x: number, z: number) => !iceBanned(x, z) && !isBlocked(x, z, 0, BLOCK_HALF);
