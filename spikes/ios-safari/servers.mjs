// Starts the host (app origin 4700, preview origin 4701), the Vite dev server (4750) and the results/control server (4702).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startHost, createServer } from './host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const label = path.join(here, 'sample-app/src/label.js');
const results = [];
let host;
const kids = [];

export async function startAll() {
  fs.writeFileSync(label, "export const label = 'HMR-VERSION-0';\n");
  const vite = spawn('node', [path.join(here, 'node_modules/vite/bin/vite.js')], { cwd: path.join(here, 'sample-app'), stdio: 'ignore' });
  kids.push(vite);
  host = await startHost({ appPort: 4700, previewPort: 4701, devPort: 4750, bundledPort: 4751, distDir: here });
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const ctl = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
    if (u.pathname === '/r' && req.method === 'POST') {
      let b = ''; req.on('data', (c) => (b += c));
      req.on('end', () => { let d; try { d = JSON.parse(b); } catch { d = { raw: b }; } results.push({ t: Date.now(), ...d }); console.log('RESULT', JSON.stringify(d).slice(0, 300)); res.writeHead(204, cors).end(); });
      return;
    }
    if (u.pathname === '/r') return res.writeHead(200, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(results));
    if (u.pathname === '/edit') { fs.writeFileSync(label, `export const label = 'HMR-VERSION-${u.searchParams.get('v')}';\n`); return res.writeHead(200, cors).end(String(Date.now())); }
    if (u.pathname === '/stats') return res.writeHead(200, { ...cors, 'content-type': 'application/json' }).end(JSON.stringify(host.stats));
    res.writeHead(404, cors).end();
  });
  await new Promise((r) => ctl.listen(4702, r));
  for (let i = 0; i < 100; i++) { if (await fetch('http://127.0.0.1:4750/').then((r) => r.ok).catch(() => false)) break; await new Promise((r) => setTimeout(r, 100)); }
  return {
    results, host,
    async stop() {
      kids.forEach((k) => k.kill());
      await host.close(); ctl.closeAllConnections(); ctl.close();
      fs.writeFileSync(label, "export const label = 'HMR-VERSION-0';\n");
    },
  };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await startAll(); console.log('up'); }
