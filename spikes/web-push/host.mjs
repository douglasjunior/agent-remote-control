// Minimal "host": owns VAPID keys, serves the page, stores subscriptions, sends pushes.
import http from 'node:http';
import fs from 'node:fs';
import * as webpush from 'web-push';

const KEYS_FILE = new URL('./vapid.json', import.meta.url);
let keys;
if (fs.existsSync(KEYS_FILE)) keys = JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'));
else { keys = webpush.generateVAPIDKeys(); fs.writeFileSync(KEYS_FILE, JSON.stringify(keys), { mode: 0o600 }); }
// Neutral contact claim: no personal email.
webpush.setVapidDetails('https://agent-remote-control.invalid/contact', keys.publicKey, keys.privateKey);

export const state = { subs: new Map(), swEvents: [] };

export function startHost(port) {
  const files = { '/': ['page.html', 'text/html'], '/sw.js': ['sw.js', 'text/javascript'] };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const f = files[u.pathname];
    if (f) { res.writeHead(200, { 'content-type': f[1], 'service-worker-allowed': '/' }); return res.end(fs.readFileSync(new URL('./' + f[0], import.meta.url))); }
    if (u.pathname.startsWith('/scope/') ) { // distinct scopes, same SW script
      if (u.pathname.endsWith('/sw.js')) { res.writeHead(200, { 'content-type': 'text/javascript', 'service-worker-allowed': u.pathname.replace('sw.js','') }); return res.end(fs.readFileSync(new URL('./sw.js', import.meta.url))); }
      res.writeHead(200, { 'content-type': 'text/html' }); return res.end('ok');
    }
    if (u.pathname === '/vapid') { res.end(keys.publicKey); return; }
    if (u.pathname === '/vapid2') { res.end(state.key2); return; }
    let body = ''; req.on('data', d => body += d); req.on('end', () => {
      if (u.pathname === '/subscribe') { const { id, sub } = JSON.parse(body); state.subs.set(id, sub); res.end('ok'); }
      else if (u.pathname === '/sw-event') { const e = { ...JSON.parse(body), t: Date.now() }; state.swEvents.push(e); res.end('ok'); }
      else { res.writeHead(404); res.end(); }
    });
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r(server)));
}
export { webpush, keys };
