import { type ItemId, SHOPS, type ShopId, atCounter, itemOf } from '@iter/shared';

export interface Order { id: number; item: ItemId; text?: string | undefined; /** When the shopkeeper began on it. */ since?: number }
interface Buyer { x: number; z: number; woods: boolean }

/** The players waiting at each shop. Coins are not touched here: they are only taken in the same step that hands the thing over. */
export class Counters {
  lines = Object.fromEntries(SHOPS.map((s) => [s.id, []])) as unknown as Record<ShopId, Order[]>;
  /** Shops whose line people should be told about. */
  changed = new Set<ShopId>();

  waiting(item: ItemId) { return this.lines[itemOf(item).shop].filter((o) => o.item === item).length; }
  has(id: number) { return SHOPS.some((s) => this.lines[s.id].some((o) => o.id === id)); }
  add(order: Order) {
    const { shop } = itemOf(order.item);
    this.lines[shop].push(order);
    this.changed.add(shop);
  }
  /** Out of any line, without a word. */
  remove(id: number) {
    for (const { id: shop } of SHOPS) {
      const n = this.lines[shop].findIndex((o) => o.id === id);
      if (n >= 0) { this.lines[shop].splice(n, 1); this.changed.add(shop); }
    }
  }
  left(shop: ShopId, now: number) { const o = this.lines[shop][0]; return o ? Math.max(0, itemOf(o.item).ms - (now - (o.since ?? now))) : 0; }

  tick(now: number, players: ReadonlyMap<number, Buyer>): { order: Order; e: 'ready' | 'left' }[] {
    const out: { order: Order; e: 'ready' | 'left' }[] = [];
    for (const { id: shop } of SHOPS) {
      for (const order of [...this.lines[shop]]) {
        const p = players.get(order.id);
        if (p && !p.woods && atCounter(shop, p.x, p.z, 1.5)) continue;
        this.remove(order.id);
        if (p) out.push({ order, e: 'left' });
      }
      const first = this.lines[shop][0];
      if (!first) continue;
      if (first.since === undefined) { first.since = now; this.changed.add(shop); }
      if (now - first.since < itemOf(first.item).ms) continue;
      this.remove(first.id);
      out.push({ order: first, e: 'ready' });
    }
    return out;
  }
}
