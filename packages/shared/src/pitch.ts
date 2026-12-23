import { AREAS, type Area } from './campusLayout.ts';

/** Centre, size and rotation of a pitch, taken from its longest side. */
export function orient(a: Area) {
  let best = { len: 0, ang: 0 };
  a.polygon.forEach((p, i) => {
    const q = a.polygon[(i + 1) % a.polygon.length]!, len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len > best.len) best = { len, ang: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  });
  const cos = Math.cos(best.ang), sin = Math.sin(best.ang);
  const u = a.polygon.map(([x, z]) => x * cos + z * sin), v = a.polygon.map(([x, z]) => -x * sin + z * cos);
  const w = Math.max(...u) - Math.min(...u), d = Math.max(...v) - Math.min(...v);
  const cu = (Math.max(...u) + Math.min(...u)) / 2, cv = (Math.max(...v) + Math.min(...v)) / 2;
  // Play along the longer axis.
  const turn = d > w ? Math.PI / 2 : 0;
  return { x: cu * cos - cv * sin, z: cu * sin + cv * cos, yaw: -best.ang - turn, w: Math.max(w, d) - 2, d: Math.min(w, d) - 2 };
}
export type Oriented = ReturnType<typeof orient>;

/** The futsal pitch. Pitch-local u runs along it (goals at each end) and v across it. */
export const PITCH = orient(AREAS.find((a) => a.kind === 'futsal')!);
/** Goals stand `inset` metres inside the marked surface, matching the drawn posts. */
export const GOAL = { inset: 0.7, width: 3.2, height: 2, line: PITCH.w / 2 - 0.7 } as const;
export const BALL_RADIUS = 0.22;
export const KICK_REACH = 1.6;
export const KICK_COOLDOWN = 250;
/** Hold this long for full power. */
export const KICK_CHARGE = 800;
/** Match data is only sent this close to the pitch centre. */
export const FUTSAL_RANGE = 60;
export const TEAMS = [{ name: 'Blue', color: '#2f7de1' }, { name: 'Orange', color: '#ff8a1f' }] as const;

const cos = Math.cos(PITCH.yaw), sin = Math.sin(PITCH.yaw);
/** Turns a world direction into a pitch one. */
export const dirToPitch = (dx: number, dz: number) => [dx * cos - dz * sin, dx * sin + dz * cos] as const;
export const dirToWorld = (u: number, v: number) => [u * cos + v * sin, v * cos - u * sin] as const;
export const toPitch = (x: number, z: number) => dirToPitch(x - PITCH.x, z - PITCH.z);
export function fromPitch(u: number, v: number) {
  const [x, z] = dirToWorld(u, v);
  return [PITCH.x + x, PITCH.z + z] as const;
}
/** Inside the fence. The marked surface ends a metre short of it. */
export function onPitch(x: number, z: number, margin = 0.8): boolean {
  const [u, v] = toPitch(x, z);
  return Math.abs(u) < PITCH.w / 2 + margin && Math.abs(v) < PITCH.d / 2 + margin;
}
