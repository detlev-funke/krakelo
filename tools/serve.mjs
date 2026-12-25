// Kleiner Entwicklungsserver ohne Abhängigkeiten: node tools/serve.mjs [ordner] [port] [präfix, z. B. /krakelo/]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.wasm': 'application/wasm' };
export const serve = (dir = '.', port = 8080, prefix = '/') => new Promise((ok) => {
  const s = createServer(async (q, r) => {
    try {
      let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (!p.startsWith(prefix)) { r.writeHead(404).end('404'); return; } p = p.slice(prefix.length) || 'index.html';
      const b = await readFile(join(dir, normalize('/' + p))); r.writeHead(200, { 'Content-Type': T[extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(b);
    } catch { r.writeHead(404).end('404'); }
  }).listen(port, '127.0.0.1', () => ok(s));
});
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { const p = +(process.argv[3] || 8080), x = process.argv[4] || '/'; await serve(process.argv[2] || '.', p, x); console.log(`http://localhost:${p}${x}`); }
