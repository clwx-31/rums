// Minimal static server for development and for previewing the build under a base path.
// Usage: node scripts/serve.mjs <dir> [--base /rums/] [--port 5173]
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

const args = process.argv.slice(2);
const dir = resolve(args[0] && !args[0].startsWith('--') ? args[0] : 'site');
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const base = opt('--base', '/');
const port = Number(opt('--port', process.env.PORT || 5173));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png' };

export function createServer(root = dir, basePath = base) {
  return http.createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (!p.startsWith(basePath)) { res.writeHead(302, { location: basePath }); res.end(); return; }
    p = p.slice(basePath.length);
    let f = resolve(join(root, p));
    if (f !== root && !f.startsWith(root + sep)) { res.writeHead(403); res.end(); return; }
    try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); } catch { /* fall through */ }
    try {
      const body = await readFile(f);
      res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      try { const nf = await readFile(join(root, '404.html')); res.writeHead(404, { 'content-type': TYPES['.html'] }); res.end(nf); }
      catch { res.writeHead(404); res.end('Not found'); }
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createServer().listen(port, '127.0.0.1', () => console.log(`Serving ${dir} at http://127.0.0.1:${port}${base}`));
}
