// Tiny static server for local use: node serve.mjs [port]
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('./public', import.meta.url)), port = +process.argv[2] || 8080;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };
createServer((q, r) => {
  let f;
  try {
    f = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (f !== root && !f.startsWith(root + sep)) throw 0;
    if (statSync(f).isDirectory()) f = join(f, 'index.html');
    r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream', 'content-length': statSync(f).size, 'cache-control': f.includes(sep + 'tiles' + sep) ? 'max-age=86400' : 'no-cache' });
  } catch { r.writeHead(404); return r.end('Not found'); }
  createReadStream(f).pipe(r);
}).listen(port, '127.0.0.1', () => console.log(`Mars map: http://localhost:${port}`));
