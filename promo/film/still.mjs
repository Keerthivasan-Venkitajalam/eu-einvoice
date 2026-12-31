// node still.mjs <folder> <second or scene:second> …   Single pictures, to look at before anything is filmed. SIZE=720 makes them smaller.
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';
import { S } from './lines.mjs';
const here = import.meta.dirname, types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2' };
export async function open() {
  const server = createServer((q, r) => { const p = decodeURIComponent(q.url.split('?')[0]); const f = p.startsWith('/three/') ? join(here, 'node_modules', p) : join(here, p); if (p.includes('..') || !existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(r); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.env.FAST ? ['--force_high_performance_gpu'] : [])] });
  const page = await browser.newPage(); page.on('pageerror', (e) => console.error('page:', e.message)); page.on('console', (m) => m.type() === 'error' && console.error('page:', m.text().slice(0, 900)));
  await page.goto(`http://127.0.0.1:${server.address().port}/stage.html`); await page.waitForFunction(() => window.ready, null, { timeout: 90000 });
  const quit = () => Promise.race([browser.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 4000))]).then(() => { server.closeAllConnections(); server.close(); });
  return { page, quit, close: async () => { await quit(); setTimeout(() => process.exit(0), 300).unref(); } };
}
if (process.argv[1] === import.meta.filename) {
  const { page, close } = await open(); console.log(await page.evaluate(() => window.gpu));
  mkdirSync(process.argv[2], { recursive: true });
  for (const a of process.argv.slice(3)) { const [id, x] = a.includes(':') ? a.split(':') : [null, a], t = id ? S[id].start + Number(x) : Number(x), t0 = Date.now(); const url = await page.evaluate((s) => window.render(s), { width: +(process.env.SIZE ?? 1080), samples: 6, steps: [t] }); writeFileSync(join(process.argv[2], `${a.replace(':', '-')}.jpg`), Buffer.from(url.split(',')[1], 'base64')); if (process.env.TIME) console.log(a, Date.now() - t0, 'ms'); }
  await close();
}
