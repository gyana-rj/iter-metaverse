import { ROUTE_LENGTH, START, drive, routeAt, type Rider } from '@iter/shared';

/** Rides the course the way a careful person would: look ahead, steer there, slow down for bends. */
export function autopilot() {
  const p: Rider & { along: number } = { x: START.x, y: 0, z: START.z, yaw: START.yaw, speed: 0, along: 0 };
  return {
    p,
    step(dt: number) {
      const near = (d: number) => { const g = routeAt(Math.min(d, ROUTE_LENGTH)); return Math.hypot(g.x - p.x, g.z - p.z); };
      // Nearest spot on the next few metres; looking past a hairpin keeps it from orbiting the corner.
      for (let d = p.along + 0.5, best = near(p.along) + 0.3; d < p.along + 8; d += 0.5) if (near(d) < best) { best = near(d); p.along = d; }
      const turnTo = (ahead: number) => {
        const g = routeAt(Math.min(ROUTE_LENGTH, p.along + ahead)), want = Math.atan2(g.x - p.x, g.z - p.z);
        return Math.atan2(Math.sin(want - p.yaw), Math.cos(want - p.yaw));
      };
      const target = Math.max(4.5, 16 - Math.max(Math.abs(turnTo(6)), Math.abs(turnTo(14))) * 16);
      drive(p, p.speed < target ? 1 : p.speed > target + 1 ? -1 : 0, Math.max(-1, Math.min(1, -turnTo(3 + p.speed * 0.25) * 4)), dt);
    },
  };
}
