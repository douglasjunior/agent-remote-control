// Web Push test host for a Home Screen web app. Usage: node push/push-host.mjs [port]   (HTTPS with certs/ when TLS=1)
// Open https://<name>:<port>/ in iOS Safari, Add to Home Screen, open the icon, tap "Enable push", then press Enter here to send a push.
import fs from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as webpush from 'web-push';
import { createServer } from '../host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] ?? 4780);
const keysFile = path.join(here, 'vapid.json');
const keys = fs.existsSync(keysFile) ? JSON.parse(fs.readFileSync(keysFile, 'utf8')) : webpush.generateVAPIDKeys();
fs.writeFileSync(keysFile, JSON.stringify(keys), { mode: 0o600 });
webpush.setVapidDetails('https://agent-remote-control.invalid/contact', keys.publicKey, keys.privateKey);
const subs = new Map();
const files = {
  '/': ['index.html', 'text/html'], '/sw.js': ['sw.js', 'text/javascript'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
};
const server = createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const f = files[u.pathname];
  if (f) { res.writeHead(200, { 'content-type': f[1], 'cache-control': 'no-cache' }); return res.end(fs.readFileSync(path.join(here, f[0]))); }
  if (u.pathname === '/vapid') return res.end(keys.publicKey);
  let body = ''; req.on('data', (d) => (body += d));
  req.on('end', () => {
    if (u.pathname === '/subscribe') { const { id, sub } = JSON.parse(body); subs.set(id, sub); console.log('SUBSCRIBED', id, sub.endpoint.slice(0, 60)); return res.end('ok'); }
    if (u.pathname === '/log') { console.log('PAGE', body); return res.end('ok'); }
    res.writeHead(404).end();
  });
});
server.listen(port, () => console.log(`push host on ${process.env.TLS ? 'https' : 'http'}://localhost:${port}/  (press Enter to send a push to every subscription)`));
readline.createInterface({ input: process.stdin }).on('line', async () => {
  for (const [id, sub] of subs) {
    try { const r = await webpush.sendNotification(sub, JSON.stringify({ title: 'ARC', body: `push at ${new Date().toISOString()}` }), { TTL: 60, urgency: 'high' }); console.log('SENT', id, r.statusCode); }
    catch (e) { console.log('SEND FAILED', id, e.statusCode, e.body); }
  }
  if (!subs.size) console.log('no subscriptions yet');
});
