import type { Vec2 } from './campusLayout.ts';

export function lineDistance(x: number, z: number, line: readonly Vec2[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1]!, [bx, bz] = line[i]!;
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    const ox = x - ax - t * dx, oz = z - az - t * dz;
    best = Math.min(best, ox * ox + oz * oz);
  }
  return Math.sqrt(best); // hypot for every piece is many times slower
}
