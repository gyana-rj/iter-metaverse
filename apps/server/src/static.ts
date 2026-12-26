import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2',
};

/** Reads a built folder into memory once. Only those exact paths are served, so a request can never reach another file. `site` is this site's own address, for the link preview picture. */
export function serveFolder(dir?: string, site = '') {
  const files = new Map<string, { body: Buffer; zip: Buffer; type: string; etag: string }>();
  if (dir && existsSync(join(dir, 'index.html')))
    for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (!f.isFile()) continue;
      const path = join(f.parentPath, f.name), raw = readFileSync(path);
      const body = site && f.name === 'index.html' ? Buffer.from(raw.toString().replace('content="/preview.jpg"', `content="${site}/preview.jpg"`)) : raw;
      files.set(`/${relative(dir, path).split(sep).join('/')}`, { body, zip: gzipSync(body), type: TYPES[extname(path)] ?? 'application/octet-stream', etag: `W/"${createHash('sha256').update(body).digest('base64url')}"` });
    }

  return (req: IncomingMessage, res: ServerResponse) => {
    if (req.url?.split('?')[0] === '/healthz' && (req.method === 'GET' || req.method === 'HEAD'))
      return void res.writeHead(200, { 'content-type': 'text/plain', 'cache-control': 'no-store' }).end('ok');
    if (!files.size) return void res.end('ITER campus server is running. Run "pnpm build" to serve the web app here too.\n');
    if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
    const path = (req.url ?? '/').split('?')[0]!, file = files.get(path === '/' ? '/index.html' : path);
    if (!file) return void res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found\n');
    const cache = {
      vary: 'accept-encoding', etag: file.etag,
      // Vite puts a hash in every asset name, so those never go stale. Browsers ask about the rest each time, and hear 304 if it is the same.
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (req.headers['if-none-match']?.includes(file.etag)) return void res.writeHead(304, cache).end();
    const zip = /\bgzip\b/.test(String(req.headers['accept-encoding'])), body = zip ? file.zip : file.body;
    res.writeHead(200, {
      'content-type': file.type, 'content-length': body.length, 'x-content-type-options': 'nosniff',
      ...cache,
      ...(zip && { 'content-encoding': 'gzip' }),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}
