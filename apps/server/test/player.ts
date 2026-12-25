import type { ClientMessage, ServerMessage } from '@iter/shared';
import { BACK_GATE, SPRINT_SPEED, TO_CAMPUS, TRAVEL, WOODS_SPRINT, atCrossing, inWoods, woodsHeight } from '@iter/shared';
import { WebSocket } from 'ws';

type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A player that walks, for tests: `at` is where it stands and `log` everything it was told. */
export async function player(port: number, name: string, room: string, token?: string) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`), log: ServerMessage[] = [];
  ws.on('message', (d) => log.push(JSON.parse(d.toString()) as ServerMessage));
  await new Promise((r) => ws.once('open', r));
  const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
  async function wait<T extends ServerMessage['t']>(t: T, ok: (m: Of<T>) => boolean = () => true): Promise<Of<T>> {
    for (let i = 0; i < 300; i++) {
      const hit = log.find((m): m is Of<T> => m.t === t && ok(m as Of<T>));
      if (hit) return hit;
      await sleep(10);
    }
    throw new Error(`${name} never received ${t}`);
  }
  send({ t: 'join', name, badge: "CSE '27", hostel: 'BH-1', color: '#e4572e', room, ...(token && { token }) });
  const welcome = await wait('welcome'), info = welcome.players.find((p) => p.id === welcome.id)!;
  const at = { x: info.x, y: info.y, z: info.z, seq: 0 };
  /** Walks in a straight line at an honest speed. */
  const go = async (x: number, z: number) => {
    const speed = inWoods(at.x) ? WOODS_SPRINT : SPRINT_SPEED;
    while (Math.hypot(x - at.x, z - at.z) > 0.05) {
      const d = Math.hypot(x - at.x, z - at.z), k = Math.min(1, (speed * 0.05) / d);
      Object.assign(at, { x: at.x + (x - at.x) * k, z: at.z + (z - at.z) * k });
      at.y = inWoods(at.x) ? woodsHeight(at.x, at.z) : 0;
      send({ t: 'move', ...at, yaw: 0, anim: 2 });
      if (atCrossing(at.x, at.z)) return;
      await sleep(50);
    }
  };
  const moved = async (ok: (m: Of<'correct'>) => boolean) => { const c = await wait('correct', (m) => m.seq > at.seq && ok(m)); Object.assign(at, { x: c.x, y: c.y, z: c.z, seq: c.seq }); return c; };
  /** Fast travel to the stop nearest the Back Gate, then through the open leaf. */
  const enter = async () => {
    send({ t: 'teleport', zoneId: 'cafeteria' });
    await moved(() => true);
    const stop = TRAVEL.find((z) => z.id === 'cafeteria')!; // arrivals are spread out, so start from the same spot every time
    await go(stop.x, stop.z);
    await go(TO_CAMPUS.x, TO_CAMPUS.z);
    await go(TO_CAMPUS.x - Math.sin(BACK_GATE.yaw) * 5, TO_CAMPUS.z - Math.cos(BACK_GATE.yaw) * 5);
    return moved((m) => inWoods(m.x));
  };
  return { ws, log, send, wait, at, go, moved, enter, id: welcome.id, welcome };
}
