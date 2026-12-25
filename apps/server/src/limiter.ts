import type { IncomingMessage } from 'node:http';
import { isIPv6 } from 'node:net';

/** Token bucket: `burst` actions at once, refilled over `perMs`. */
export class Limiter {
  private tokens: number;
  private last = performance.now();
  private burst: number;
  private perMs: number;
  constructor(burst: number, perMs: number) {
    this.tokens = this.burst = burst;
    this.perMs = perMs;
  }
  private refill() {
    const now = performance.now();
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) * this.burst) / this.perMs);
    this.last = now;
  }
  take(cost = 1): boolean {
    this.refill();
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
  get full() { this.refill(); return this.tokens >= this.burst; }
}

/** One college Wi-Fi is one address, so these leave room for a full room of 60 behind it, twice over for reloads. */
export const PER_ADDRESS = { open: 100, connects: 120, joins: 120, adminTries: 5, perMs: 60_000 };

/** Who is connecting. A header is believed only when the host in front always writes it itself; anyone can send any other. */
export function clientAddress(req: IncomingMessage, trustedHeader?: string): string {
  const sent = trustedHeader && req.headers[trustedHeader];
  const ip = (typeof sent === 'string' && sent.trim() || req.socket.remoteAddress || 'unknown').replace(/^::ffff:(?=\d+\.)/i, '');
  if (!isIPv6(ip)) return ip;
  // One home or phone gets a whole /64 of IPv6 addresses, so count the block and not the single address.
  const [head = '', tail] = ip.split('::'), a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  const all = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return all.slice(0, 4).map((h) => h.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}

interface Use { open: number; connects: Limiter; joins: Limiter; adminTries: Limiter }
export class Addresses {
  private all = new Map<string, Use>();
  private get(ip: string): Use {
    let u = this.all.get(ip);
    if (!u) {
      const { connects, joins, adminTries, perMs } = PER_ADDRESS;
      this.all.set(ip, (u = { open: 0, connects: new Limiter(connects, perMs), joins: new Limiter(joins, perMs), adminTries: new Limiter(adminTries, perMs) }));
    }
    return u;
  }
  connect(ip: string): boolean {
    const u = this.get(ip);
    if (u.open >= PER_ADDRESS.open || !u.connects.take()) return false;
    u.open++;
    return true;
  }
  close(ip: string) { this.get(ip).open--; }
  join(ip: string) { return this.get(ip).joins.take(); }
  adminTry(ip: string) { return this.get(ip).adminTries.take(); }
  /** Forgets addresses that are gone and owe nothing, so the list cannot grow for ever. */
  sweep() { for (const [ip, u] of this.all) if (!u.open && u.connects.full && u.joins.full && u.adminTries.full) this.all.delete(ip); }
}
