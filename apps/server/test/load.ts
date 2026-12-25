/** Load check: `node apps/server/test/load.ts [clients] [seconds] [port]`. With a port (8787 for the dev site) everyone walks about the main gate, so a browser can join and look. Clients run in their own process so they do not slow the ticks they measure. */
import { fork } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HAIR_STYLES, SKIN_TONES, type ClientMessage, type ServerMessage } from '@iter/shared';
import { WebSocket } from 'ws';
import { startServer } from '../src/index.ts';
import { autopilot } from './autopilot.ts';

const CLIENTS = Number(process.argv[2]) || 30, SECONDS = Number(process.argv[3]) || 60, PORT = Number(process.argv[4]) || 0;

async function client(i: number, port: number, bytes: number[], counts: Record<string, number>) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`), kind = PORT ? 2 : i % 3; // footballers, riders, walkers
  const say = (m: ClientMessage) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));
  let seq = 0, me = { x: 0, z: 0 }, home = me, t = i, rider = autopilot(), ball = [0, 0, 0];
  bytes[i] = 0;
  ws.on('message', (d) => {
    bytes[i]! += (d as Buffer).length;
    const m = JSON.parse(String(d)) as ServerMessage;
    counts[m.t] = (counts[m.t] ?? 0) + 1;
    if (m.t === 'welcome') home = me = m.players.find((p) => p.id === m.id)!;
    if (m.t === 'correct') {
      ({ seq } = m);
      home = me = { x: m.x, z: m.z };
      rider = autopilot();
      Object.assign(rider.p, me);
    }
    if (m.t === 'futsal:snap') ({ ball } = m);
  });
  await new Promise((r) => ws.once('open', r));
  say({ t: 'join', name: `Load ${i}`, badge: "CSE '27", hostel: 'BH-1', color: '#e4572e', hair: HAIR_STYLES[i % 3]!, skin: SKIN_TONES[i % 6]!, room: 'campus', token: i.toString(16).padStart(32, '0') });
  setTimeout(() => say({ t: 'teleport', zoneId: ['futsal', 'race-start', 'main-gate'][kind]! }), 300);
  setTimeout(() => say(kind === 0 ? { t: 'futsal:join' } : kind === 1 ? { t: 'ride', on: true } : { t: 'rush:start' }), 1000);
  setInterval(() => {
    t += 0.05;
    let yaw = 0;
    if (kind === 1) {
      for (let k = 0; k < 3; k++) rider.step(1 / 60);
      if (rider.p.along > 412) rider.p.along = 0;
      ({ x: me.x, z: me.z, yaw } = rider.p);
    } else {
      const to = kind === 0 && ball[0] ? { x: ball[0], z: ball[2]! } : { x: home.x + Math.sin(t) * 3, z: home.z + Math.cos(t) * 3 };
      const dx = to.x - me.x, dz = to.z - me.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, 0.27 / d);
      me = { x: me.x + dx * k, z: me.z + dz * k };
      yaw = Math.atan2(dx, dz);
      if (kind === 0 && d < 1.5) say({ t: 'kick', power: 0.7 });
    }
    say({ t: 'move', seq, x: me.x, y: 0, z: me.z, yaw, anim: 1 });
  }, 50);
}

if (process.send) {
  process.once('message', async ({ port }: { port: number }) => {
    const bytes: number[] = [], counts: Record<string, number> = {};
    await Promise.all(Array.from({ length: CLIENTS }, (_, i) => client(i, port, bytes, counts)));
    setTimeout(() => process.send!({ bytes, counts }, () => process.exit()), SECONDS * 1000);
  });
} else {
  const ticks: number[] = [], dir = mkdtempSync(join(tmpdir(), 'iter-load-'));
  const server = await startServer({ openGate: true, port: PORT, profilesFile: join(dir, 'profiles.json'), noticesFile: join(dir, 'notices.json'), onTick: (ms) => ticks.push(ms) });
  const child = fork(import.meta.filename, process.argv.slice(2));
  child.send({ port: server.port });
  child.once('message', ({ bytes, counts }: { bytes: number[]; counts: Record<string, number> }) => {
    const sorted = ticks.toSorted((a, b) => a - b), kb = bytes.map((b) => b / 1024 / SECONDS), avg = (l: number[]) => l.reduce((s, n) => s + n, 0) / l.length;
    console.log(`${CLIENTS} clients, ${SECONDS} s, ${ticks.length} ticks`);
    console.log(`tick ms: average ${avg(ticks).toFixed(2)}, p99 ${sorted[Math.floor(sorted.length * 0.99)]!.toFixed(2)}, worst ${sorted.at(-1)!.toFixed(2)}`);
    console.log('slowest:', ticks.map((ms, i) => ({ ms, at: i / 20 })).toSorted((a, b) => b.ms - a.ms).slice(0, 5).map((t) => `${t.ms.toFixed(1)} ms at ${t.at.toFixed(0)} s`).join(', '));
    console.log(`received per client: average ${avg(kb).toFixed(1)} KB/s, highest ${Math.max(...kb).toFixed(1)} KB/s`);
    console.log('messages:', JSON.stringify(counts));
    server.close();
  });
}
