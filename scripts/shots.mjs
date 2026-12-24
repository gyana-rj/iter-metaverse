// Screenshots and costs at the fixed views of the visual pass. Needs the web dev server and Playwright, which is not a project dependency:
//   PLAYWRIGHT=/path/to/node_modules/playwright node scripts/shots.mjs <out folder> [url]
// Options (env): QUALITY=high|balanced|both, TIME=day|evening|both, SIZE=1440x810, ONLY=spawn,futsal, HUD=1, COST=0 (pictures only, safe to run several at once), EXTRA='{"name":[x,y,z,lookX,lookY,lookZ,meX,meZ]}'
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright');
const [out = 'shots', url = 'http://localhost:5199/'] = process.argv.slice(2);
const { QUALITY = 'both', TIME = 'day', SIZE = '1440x810', ONLY, HUD, COST, EXTRA } = process.env;
const [width, height] = SIZE.split('x').map(Number);
/** Camera, what it looks at, then where the player stands (shadows and near detail follow the player). Null camera: the game's own. */
const VIEWS = {
  spawn: [null, null, null, null, null, null, -23.5, -116.5],
  'c-block': [39.4, 2.6, -23, 55, 5.4, -12.5, 47, -19],
  'oyo-garden': [77, 2.4, 87.5, 55, 2.6, 72, 70, 84],
  futsal: [24.5, 3.2, -25.5, 48, 2.6, -37, 27, -27],
  'hostel-street': [40.6, 2.5, -65.5, 45.4, 5.8, -84, 42.2, -73],
  'e-block': [31.5, 2.4, 27.5, 50, 7.6, 43, 36.5, 34],
  library: [-20.5, 2.4, -7.5, -14.2, 6.4, 12, -17.8, 0.5],
  ...(EXTRA && JSON.parse(EXTRA)),
};
const both = (v, a, b) => (v === 'both' ? [a, b] : [v]);

mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('page error', e.message));
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.error(m.type(), m.text().slice(0, 300)); });
await page.goto(url);
await page.waitForFunction(() => window.__iter?.gl);
if (!HUD) await page.addStyleTag({ content: 'main > :not(:first-child) { display: none !important }' });
// Join without a server, so nothing but this player moves.
await page.evaluate(async () => {
  const { set } = await import('/src/store.ts');
  const p = { id: 1, name: 'Tester', badge: "CSE '27", hostel: 'BH-3', color: '#e4572e', hair: 'short', skin: '#bd8459', x: 0, y: 0, z: 0, yaw: 0, anim: 0, riding: false, level: 1, look: {} };
  set({ status: 'online', myId: 1, profile: p, players: [p] });
});
await page.waitForTimeout(2500);
const rows = [];
for (const quality of both(QUALITY, 'high', 'balanced')) for (const time of both(TIME, 'day', 'evening')) {
  await page.evaluate(async ([quality, evening]) => (await import('/src/store.ts')).set({ quality, evening }), [quality, time === 'evening']);
  await page.waitForTimeout(1500);
  for (const [name, v] of Object.entries(VIEWS)) {
    if (ONLY && !ONLY.split(',').includes(name)) continue;
    await page.evaluate((v) => {
      Object.assign(__iter.me, { x: v[6], z: v[7], y: 0, vy: 0, yaw: 0, camYaw: Math.PI, camPitch: 0.16 });
      __iter.view = v[0] === null ? undefined : v.slice(0, 6);
    }, v);
    await page.waitForTimeout(500);
    const file = `${out}/${name}-${quality}-${time}`;
    await page.screenshot({ path: `${file}.png` });
    if (COST === '0') continue;
    const cost = await page.evaluate(() => {
      const { gl, advance } = __iter, c = gl.getContext(), px = new Uint8Array(4), N = 60;
      const step = () => { advance(performance.now()); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); };
      for (let i = 0; i < 8; i++) step();
      const ms = [];
      for (let i = 0; i < N; i++) { const t = performance.now(); step(); ms.push(performance.now() - t); }
      // Whole frames, shadow and effect passes included. Shadows are drawn every other frame, so average an even number.
      gl.info.autoReset = false;
      gl.info.reset();
      for (let i = 0; i < 4; i++) step();
      const calls = gl.info.render.calls / 4, triangles = Math.round(gl.info.render.triangles / 4);
      gl.info.autoReset = true;
      ms.sort((a, b) => a - b);
      return { calls, triangles, ms: +ms[N / 2].toFixed(2), p95: +ms[Math.floor(N * 0.95)].toFixed(2), ratio: gl.getPixelRatio() };
    });
    rows.push({ view: name, quality, time, ...cost });
  }
}
if (rows.length) console.table(rows);
if (rows.length) writeFileSync(`${out}/costs-${width}x${height}.json`, JSON.stringify(rows, null, 1));
await browser.close();
