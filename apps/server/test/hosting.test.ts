import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { ServerMessage } from '@iter/shared';
import { WebSocket } from 'ws';
import { startServer } from '../src/index.ts';

const temp = () => mkdtempSync(join(tmpdir(), 'iter-'));

test('the built web app is served, and nothing outside it', async () => {
  const root = temp(), webDir = join(root, 'dist');
  mkdirSync(join(webDir, 'assets'), { recursive: true });
  writeFileSync(join(webDir, 'index.html'), '<title>ITER</title><meta content="/preview.jpg">');
  writeFileSync(join(webDir, 'assets/app-1a2b.js'), 'let x = 1;');
  writeFileSync(join(root, 'secret.txt'), 'no');
  const s = await startServer({ openGate: true, port: 0, webDir, siteUrl: 'https://campus.example/' });
  const get = (path: string, headers = {}) => fetch(`http://localhost:${s.port}${path}`, { headers });
  try {
    const page = await get('/?room=friends');
    assert.equal(await page.text(), '<title>ITER</title><meta content="https://campus.example/preview.jpg">', 'link previews get a full address');
    assert.equal(page.headers.get('cache-control'), 'no-cache');
    const etag = page.headers.get('etag')!, again = await get('/', { 'if-none-match': etag });
    assert.deepEqual([again.status, await again.text(), again.headers.get('etag')], [304, '', etag], 'an unchanged file is not sent twice');
    assert.equal((await get('/', { 'if-none-match': 'W/"old"' })).status, 200, 'a changed file is');
    const js = await get('/assets/app-1a2b.js');
    assert.equal(await js.text(), 'let x = 1;');
    assert.match(js.headers.get('content-type')!, /javascript/);
    assert.match(js.headers.get('cache-control')!, /immutable/);
    const health = await get('/healthz');
    assert.deepEqual([health.status, await health.text()], [200, 'ok']);
    for (const path of ['/..%2fsecret.txt', '/%2e%2e/secret.txt', '/missing.js']) assert.equal((await get(path)).status, 404);
  } finally { s.close(); }
});

async function visit(port: number, room: string, post?: string) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  await new Promise((r) => ws.once('open', r));
  const next = (t: ServerMessage['t']) => new Promise<ServerMessage>((r) => ws.on('message', (d) => { const m = JSON.parse(String(d)) as ServerMessage; if (m.t === t) r(m); }));
  const hello = next('welcome'), posted = next('notices');
  ws.send(JSON.stringify({ t: 'join', name: 'Asha', badge: "CSE '27", hostel: 'BH-1', color: '#e4572e', room }));
  const welcome = await hello as Extract<ServerMessage, { t: 'welcome' }>;
  if (post) { ws.send(JSON.stringify({ t: 'notice', text: post })); await posted; }
  ws.close();
  return welcome;
}

test('main-room notices survive a restart; private rooms are not written down', async () => {
  const noticesFile = join(temp(), 'data/notices.json');
  const a = await startServer({ openGate: true, port: 0, noticesFile });
  await visit(a.port, 'campus', 'Fest on Friday');
  await visit(a.port, 'secret', 'private');
  a.close();
  const b = await startServer({ openGate: true, port: 0, noticesFile });
  const w = await visit(b.port, 'campus');
  b.close();
  assert.equal(w.notices[0]!.text, 'Fest on Friday');
  assert.ok(w.id > w.notices[0]!.id, 'ids keep counting up');
  assert.ok(!readFileSync(noticesFile, 'utf8').includes('private'));
});

test('a damaged notices file does not stop the server', async () => {
  const noticesFile = join(temp(), 'notices.json');
  writeFileSync(noticesFile, '{oops');
  const s = await startServer({ openGate: true, port: 0, noticesFile });
  assert.equal((await visit(s.port, 'campus')).notices.length, 1);
  s.close();
});
