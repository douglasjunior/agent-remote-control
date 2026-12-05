// Records the first load (cold cache) of the sample app against `vite dev` and against a static `vite build`.
// Output: results/app-dev.json and results/app-build.json (list of resources with their body bytes).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const app = path.join(root, 'sample-app');
await mkdir(path.join(root, 'results'), { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
function staticServer(port) {
  const s = createServer(async (req, res) => {
    const p = req.url === '/' ? '/index.html' : req.url.split('?')[0];
    try {
      const body = await readFile(path.join(app, 'dist', p));
      res.writeHead(200, { 'content-type': types[path.extname(p)] ?? 'application/octet-stream' }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  return new Promise(r => s.listen(port, '127.0.0.1', () => r(s)));
}

async function load(browser, url) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const resources = [];
  const pending = [];
  page.on('response', res => pending.push((async () => {
    const body = await res.body().catch(() => Buffer.alloc(0));
    resources.push({ url: new URL(res.url()).pathname + new URL(res.url()).search, status: res.status(),
      bytes: body.length, gzipBytes: gzipSync(body).length,
      headerBytes: Object.entries(res.headers()).reduce((n, [k, v]) => n + k.length + v.length + 4, 15) });
  })()));
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'networkidle' });
  const localMs = Date.now() - t0;
  await Promise.all(pending);
  await ctx.close();
  const sum = k => resources.reduce((n, r) => n + r[k], 0);
  return { url, requests: resources.length, bodyBytes: sum('bytes'), gzipBytes: sum('gzipBytes'),
    headerBytes: sum('headerBytes'), localLoadMs: localMs, resources };
}

const browser = await chromium.launch();
const dev = spawn('npx', ['vite', '--port', '4410', '--strictPort'], { cwd: app, stdio: 'pipe' });
await new Promise(r => dev.stdout.on('data', d => String(d).includes('4410') && r()));
await load(browser, 'http://127.0.0.1:4410/'); // primes the dependency pre-bundling (a one-time cost on the dev server)
const devResult = await load(browser, 'http://127.0.0.1:4410/');
dev.kill();
const srv = await staticServer(4411);
const buildResult = await load(browser, 'http://127.0.0.1:4411/');
srv.close(); await browser.close();
await writeFile(path.join(root, 'results/app-dev.json'), JSON.stringify(devResult, null, 1));
await writeFile(path.join(root, 'results/app-build.json'), JSON.stringify(buildResult, null, 1));
for (const [n, r] of [['dev', devResult], ['build', buildResult]])
  console.log(n, { requests: r.requests, bodyKB: (r.bodyBytes / 1024).toFixed(1), gzipKB: (r.gzipBytes / 1024).toFixed(1), localLoadMs: r.localLoadMs });
console.log('biggest dev:', devResult.resources.sort((a, b) => b.bytes - a.bytes).slice(0, 6).map(r => `${r.url} ${(r.bytes / 1024).toFixed(0)}KB`));
process.exit(0);
