// Local preview: serves docs/ under the same base path as production (e.g. /amitai-levi-firm/).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { ROOT } from './build-site.mjs';
import { site } from '../content/site.mjs';
const BASE = new URL(site.url).pathname.replace(/\/$/, ''), PORT = +process.env.PORT || 4321;
const T = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };
createServer(async (req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/' && BASE) return res.writeHead(302, { location: BASE + '/' }).end();
  p = p.startsWith(BASE) ? p.slice(BASE.length) || '/' : p;
  let f = join(ROOT, 'docs', p);
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); res.writeHead(200, { 'content-type': T[extname(f)] || 'application/octet-stream' }).end(await readFile(f)); }
  catch { res.writeHead(404, { 'content-type': T['.html'] }).end(await readFile(join(ROOT, 'docs/404.html'))); }
}).listen(PORT, () => console.log(`Preview: http://localhost:${PORT}${BASE}/`));
