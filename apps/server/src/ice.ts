import { MELT_MS, MOST_BLOCKS, type IceRow, iceBanned, iceCanLie } from '@iter/shared';

export interface Pusher { id: number; x: number; z: number; yaw: number; woods: boolean; riding: boolean }
export interface Block { id: number; /** The last place where it could lie, also while someone carries it. */ x: number; z: number; yaw: number; vx: number; vz: number; until: number; /** Who carries it, or 0. */ by: number }

/** From the middle of a block to someone who leans on it, and how far in front it is carried. */
const TOUCH = 0.95, AHEAD = 0.85, FASTEST = 8, FRICTION = 0.5, SEND_EVERY = 95;

/**
 * Blocks of ice that slide. They are never solid: whoever walks into one pushes it, and walks through it when a wall holds it.
 * So a block cannot shut anybody in.
 */
export class Ice {
  blocks: Block[] = [];
  changed = false;
  private nextId = 1;
  private sentAt = 0;
  private was = new Map<number, { x: number; z: number; vx: number; vz: number }>();

  get full() { return this.blocks.length >= MOST_BLOCKS; }
  carriedBy(id: number) { return this.blocks.find((b) => b.by === id); }
  rows(now: number): IceRow[] { const r = (n: number) => Math.round(n * 100) / 100; return this.blocks.map((b) => [b.id, r(b.x), r(b.z), r(b.yaw), Math.max(0, Math.round(b.until - now)), b.by]); }

  give(p: Pusher, now: number) {
    this.blocks.push({ id: this.nextId++, x: p.x, z: p.z, yaw: p.yaw, vx: 0, vz: 0, until: now + MELT_MS, by: p.id });
    this.follow(this.blocks.at(-1)!, p);
    this.changed = true;
  }
  /** Down in front of whoever carries it, or on the last good spot they passed. */
  down(id: number) {
    const b = this.carriedBy(id);
    if (!b) return;
    b.by = b.vx = b.vz = 0;
    this.changed = true;
  }
  /** Off the campus, with whoever carried it. */
  take(id: number) {
    this.blocks = this.blocks.filter((b) => b.by !== id);
    this.changed = true;
  }
  private follow(b: Block, p: Pusher) {
    const x = p.x + Math.sin(p.yaw) * AHEAD, z = p.z + Math.cos(p.yaw) * AHEAD;
    if (iceCanLie(x, z)) Object.assign(b, { x, z, yaw: p.yaw });
    else if (iceCanLie(p.x, p.z)) Object.assign(b, { x: p.x, z: p.z, yaw: p.yaw });
  }

  /** Returns who lost the block they carried: it melted, or they came where ice may not go and it stayed behind. */
  tick(now: number, dt: number, players: ReadonlyMap<number, Pusher>): { id: number; e: 'melted' | 'slipped' }[] {
    const out: { id: number; e: 'melted' | 'slipped' }[] = [];
    if (!this.blocks.length) { this.was.clear(); return out; }
    for (const b of this.blocks) if (now >= b.until) { this.changed = true; if (b.by) out.push({ id: b.by, e: 'melted' }); }
    this.blocks = this.blocks.filter((b) => now < b.until);
    const pace = new Map<number, { x: number; z: number; vx: number; vz: number }>();
    for (const p of players.values()) {
      if (p.woods) continue;
      const w = this.was.get(p.id), jump = !w || Math.hypot(p.x - w.x, p.z - w.z) > 2; // fast travel is not a push
      // Steps arrive unevenly, so the pace is an average over a few of them.
      pace.set(p.id, { x: p.x, z: p.z, vx: jump ? 0 : w.vx * 0.65 + ((p.x - w.x) / dt) * 0.35, vz: jump ? 0 : w.vz * 0.65 + ((p.z - w.z) / dt) * 0.35 });
    }
    this.was = pace;
    let sliding = false;
    for (const b of this.blocks) {
      if (b.by) {
        const p = players.get(b.by);
        if (!p || p.woods || p.riding || iceBanned(p.x, p.z)) { out.push({ id: b.by, e: 'slipped' }); this.down(b.by); } else this.follow(b, p);
        continue;
      }
      for (const [id, p] of pace) {
        let dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
        if (d > TOUCH || this.carriedBy(id)) continue;
        if (d < 0.05) { dx = p.vx; dz = p.vz; d = Math.hypot(dx, dz) || 1; }
        const towards = (p.vx * dx + p.vz * dz) / d;
        if (towards < 0.4) continue;
        const want = Math.min(FASTEST, towards * 1.15 + 0.3), has = (b.vx * dx + b.vz * dz) / d;
        if (has < want) { b.vx += (dx / d) * (want - has); b.vz += (dz / d) * (want - has); }
      }
      for (const o of this.blocks) { // two blocks knock each other on
        const dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz);
        if (o === b || o.by || d > 1.05 || d < 0.01) continue;
        const hit = ((b.vx - o.vx) * dx + (b.vz - o.vz) * dz) / d;
        if (hit <= 0) continue;
        for (const [q, s] of [[b, -1], [o, 1]] as const) { q.vx += (dx / d) * hit * 0.9 * s; q.vz += (dz / d) * hit * 0.9 * s; }
      }
      if (!b.vx && !b.vz) continue;
      sliding = true;
      const v = Math.hypot(b.vx, b.vz);
      if (v > FASTEST) { b.vx *= FASTEST / v; b.vz *= FASTEST / v; }
      // Along a wall, or back from it.
      if (iceCanLie(b.x + b.vx * dt, b.z + b.vz * dt)) { b.x += b.vx * dt; b.z += b.vz * dt; }
      else if (iceCanLie(b.x + b.vx * dt, b.z)) { b.x += b.vx * dt; b.vz *= -0.3; }
      else if (iceCanLie(b.x, b.z + b.vz * dt)) { b.z += b.vz * dt; b.vx *= -0.3; }
      else { b.vx *= -0.3; b.vz *= -0.3; }
      b.yaw += (b.id % 2 ? 1 : -1) * v * dt * 0.12;
      const k = Math.exp(-FRICTION * dt);
      b.vx *= k;
      b.vz *= k;
      if (Math.hypot(b.vx, b.vz) < 0.06) { b.vx = b.vz = 0; this.changed = true; }
    }
    if (sliding && now - this.sentAt >= SEND_EVERY) this.changed = true;
    if (this.changed) this.sentAt = now;
    return out;
  }
}
