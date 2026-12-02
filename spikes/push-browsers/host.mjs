// Host of the spike: VAPID keys per host id, static pages, subscription store, push sender.
import http from 'node:http';
import fs from 'node:fs';
import * as webpush from 'web-push';

export const CONTACT = 'https://agent-remote-control.invalid/contact';
const KEYS_FILE = new URL('./vapid.json', import.meta.url);

function persistentKeys() {
  if (fs.existsSync(KEYS_FILE)) return JSON.parse(fs.readFileSync(KEYS_FILE, 'utf8'));
  const keys = webpush.generateVAPIDKeys();
  fs.writeFileSync(KEYS_FILE, JSON.stringify(keys), { mode: 0o600 });
  return keys;
}

// `default` keys persist across runs; other host ids get fresh keys per run.
export const hostKeys = new Map([['default', persistentKeys()]]);
export function keysFor(hostId) {
  if (!hostKeys.has(hostId)) hostKeys.set(hostId, webpush.generateVAPIDKeys());
  return hostKeys.get(hostId);
}

export const state = { swEvents: [] };

export function startHost(port) {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (type, file, headers = {}) => {
      res.writeHead(200, { 'content-type': type, ...headers });
      res.end(fs.readFileSync(new URL(file, import.meta.url)));
    };
    const scoped = u.pathname.match(/^\/push\/([\w-]+)\/sw\.js$/);
    if (u.pathname === '/') return send('text/html', './page.html', { 'service-worker-allowed': '/' });
    if (u.pathname === '/sw.js') return send('text/javascript', './sw.js', { 'service-worker-allowed': '/' });
    if (scoped) return send('text/javascript', './sw.js', { 'service-worker-allowed': `/push/${scoped[1]}/` });
    const vapid = u.pathname.match(/^\/vapid\/([\w-]+)$/);
    if (vapid) { res.end(keysFor(vapid[1]).publicKey); return; }
    if (u.pathname === '/events') { res.end(JSON.stringify(state.swEvents)); return; }
    let body = '';
    req.on('data', d => (body += d));
    req.on('end', () => {
      if (u.pathname === '/sw-event') { state.swEvents.push({ ...JSON.parse(body), t: Date.now() }); res.end('ok'); return; }
      res.writeHead(404); res.end();
    });
  });
  return new Promise(r => server.listen(port, '127.0.0.1', () => r(server)));
}

export function vapidDetails(hostId) {
  const k = keysFor(hostId);
  return { subject: CONTACT, publicKey: k.publicKey, privateKey: k.privateKey };
}

// Resolves with { status, latencyMs, error } for a push to `sub` signed by `hostId`.
export async function pushOnce(hostId, sub, payload, options = {}) {
  const sentAt = Date.now();
  const n = state.swEvents.length;
  try {
    const r = await webpush.sendNotification(sub, JSON.stringify({ sentAt, host: hostId, ...payload }), { ...options, vapidDetails: vapidDetails(hostId) });
    const ev = await waitFor(() => state.swEvents.slice(n).find(e => e.sentAt === sentAt), options.waitMs ?? 30000);
    return { status: r.statusCode, latencyMs: ev ? ev.t - sentAt : null, swScope: ev?.scope ?? null };
  } catch (e) {
    return { status: e.statusCode ?? null, error: (e.body || e.message || '').trim().slice(0, 200) };
  }
}

export async function waitFor(pred, ms = 30000) {
  const t = Date.now();
  while (Date.now() - t < ms) { const r = pred(); if (r) return r; await new Promise(r => setTimeout(r, 20)); }
  return null;
}

export const withTimeout = (p, ms, label) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${label} timed out after ${ms} ms`)), ms))]);
