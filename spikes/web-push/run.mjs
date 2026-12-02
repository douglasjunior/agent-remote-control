import { chromium } from 'playwright';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { startHost, state, webpush, keys } from './host.mjs';

const PORT = 4210, ORIGIN = `http://localhost:${PORT}`;
const mode = process.argv[2] || 'headless'; // headless | headed | channel
const out = (k, v) => console.log(`[${k}]`, typeof v === 'string' ? v : JSON.stringify(v));
state.key2 = webpush.generateVAPIDKeys().publicKey; // a "second host" key
const keys2 = webpush.generateVAPIDKeys(); state.key2 = keys2.publicKey;

const server = await startHost(PORT);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-push-'));
const opts = { headless: mode === 'headless', permissions: ['notifications'] };
if (mode === 'channel') opts.channel = 'chromium';
const ctx = await chromium.launchPersistentContext(dir, opts);
let page = await ctx.newPage();
page.on('console', m => out('page-console', m.text()));
await page.goto(ORIGIN + '/');
let sub;
try { sub = await page.evaluate(() => window.subscribe('/', '/vapid', '/sw.js')); }
catch (e) { out('SUBSCRIBE-FAILED', e.message.split('\n')[0]); await ctx.close(); server.close(); process.exit(2); }
out('subscription-endpoint', sub.endpoint.slice(0, 70) + '...');
out('endpoint-host', new URL(sub.endpoint).host);
out('keys-present', { p256dh: sub.keys.p256dh.length, auth: sub.keys.auth.length });

state.dir = null;
const wait = async (pred, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { const r = pred(); if (r) return r; await new Promise(r => setTimeout(r, 20)); } return null; };
async function send(sub, payload, options = {}) {
  const sentAt = Date.now();
  const body = typeof payload === 'number' ? String(sentAt).padEnd(payload, 'x') : JSON.stringify({ sentAt, ...payload });
  let res;
  try { res = await webpush.sendNotification(sub, body, options); res = { status: res.statusCode, headers: res.headers }; }
  catch (e) { return { error: true, status: e.statusCode, body: e.body, msg: e.message }; }
  const ev = await wait(() => state.swEvents.find(e => e.sentAt === sentAt));
  return { status: res.status, location: res.headers.location ? 'present' : 'absent', latencyMs: ev ? ev.t - sentAt : null, swGotLen: ev?.len };
}
// 1. page open
for (let i = 0; i < 3; i++) out('push-page-open-' + i, await send(sub, { n: i }));
// 2. page closed
await page.close();
out('pages-open', ctx.pages().length);
for (let i = 0; i < 3; i++) out('push-page-closed-' + i, await send(sub, { n: i }));
const lat = []; for (let i = 0; i < 10; i++) { const r = await send(sub, { n: i }); if (r.latencyMs) lat.push(r.latencyMs); }
lat.sort((a, b) => a - b); out('closed-page-latency-10', { all: lat, median: lat[5], max: lat[9] });
// 3. payload sizes (raw string; latency measured by SW len)
for (const size of [3993, 3994, 4000]) {
  const r = await send(sub, size); out('payload-' + size + 'B', r);
}
// 4. options
out('ttl0', await send(sub, { o: 'ttl0' }, { TTL: 0 }));
out('ttl60-urgency-high-topic', await send(sub, { o: 'u' }, { TTL: 60, urgency: 'high', topic: 'task-done' }));
out('urgency-very-low', await send(sub, { o: 'u' }, { TTL: 60, urgency: 'very-low' }));
out('topic-replace', await send(sub, { o: 't2' }, { TTL: 60, topic: 'task-done' }));
// 5. invalid subscriptions
const bad = JSON.parse(JSON.stringify(sub)); bad.endpoint = bad.endpoint.slice(0, -6) + 'AAAAAA';
out('tampered-endpoint', await send(bad, { o: 'bad' }));
out('tampered-keys', await send({ ...sub, keys: { ...sub.keys, auth: 'AAAAAAAAAAAAAAAAAAAAAA' } }, { o: 'badkey' }));
// wrong vapid key (a different host sending to this sub)
try { await webpush.sendNotification(sub, 'hi', { vapidDetails: { subject: 'https://x.invalid/c', publicKey: keys2.publicKey, privateKey: keys2.privateKey } }); out('foreign-vapid', 'accepted?!'); }
catch (e) { out('foreign-vapid-key', { status: e.statusCode, body: e.body }); }
// unsubscribe then send
const pg = await ctx.newPage(); await pg.goto(ORIGIN + '/');
out('unsubscribe', await pg.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/'); return (await (await r.pushManager.getSubscription()).unsubscribe()); }));
await new Promise(r => setTimeout(r, 1500));
out('after-unsubscribe', await send(sub, { o: 'gone' }));
// 6. multi-host
out('resubscribe-key1', await pg.evaluate(() => window.subscribe('/', '/vapid', '/sw.js')).then(s => s.endpoint.slice(-12)));
out('second-key-same-registration', await pg.evaluate(async () => {
  try { const r = await navigator.serviceWorker.getRegistration('/'); const key = await (await fetch('/vapid2')).text();
    const s = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: window.b64 ? 0 : (s=>{const p='='.repeat((4-s.length%4)%4); const x=atob((s+p).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from([...x].map(c=>c.charCodeAt(0)));})(key) });
    return 'OK ' + s.endpoint.slice(-12); } catch (e) { return e.name + ': ' + e.message; } }));
const subs = {};
for (const [name, k] of [['hostA', '/vapid'], ['hostB', '/vapid2']]) {
  const scope = `/scope/${name}/`;
  subs[name] = await pg.evaluate(([s, k]) => window.subscribe(s, k, s + 'sw.js'), [scope, k]);
  out('scope-' + name, { scope, endpointTail: subs[name].endpoint.slice(-14) });
}
out('distinct-endpoints', new Set([subs.hostA.endpoint, subs.hostB.endpoint]).size === 2);
for (const [name, kp] of [['hostA', keys], ['hostB', keys2]]) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const n = state.swEvents.length; const t0 = Date.now();
    try {
      await webpush.sendNotification(subs[name], JSON.stringify({ sentAt: t0 }), { vapidDetails: { subject: 'https://agent-remote-control.invalid/c', publicKey: kp.publicKey, privateKey: kp.privateKey } });
      const ev = await wait(() => state.swEvents[n]); out('multi-' + name, { attempt, swScope: ev?.scope, latencyMs: ev ? ev.t - t0 : null }); break;
    } catch (e) { out('multi-' + name + '-error', { attempt, status: e.statusCode, body: e.body }); await new Promise(r => setTimeout(r, 3000)); }
  }
}
// cross: host B key to host A's subscription
try { await webpush.sendNotification(subs.hostA, 'x', { vapidDetails: { subject: 'https://x.invalid/c', publicKey: keys2.publicKey, privateKey: keys2.privateKey } }); out('cross-key', 'accepted?!'); } catch (e) { out('cross-key', { status: e.statusCode, body: e.body }); }
const sub2push = subs.hostA;
// 7. browser fully closed, then relaunched
await ctx.close();
{ const sentAt = Date.now(); const before = state.swEvents.length;
  try { const r = await webpush.sendNotification(sub2push, JSON.stringify({ sentAt }), { TTL: 300 }); out('push-browser-closed', { status: r.statusCode }); } catch (e) { out('push-browser-closed', { status: e.statusCode, body: e.body }); }
  await new Promise(r => setTimeout(r, 5000)); out('delivered-while-closed', state.swEvents.length > before);
  const c2 = await chromium.launchPersistentContext(dir, opts); const p2 = await c2.newPage(); await p2.goto('about:blank');
  const ev = await wait(() => state.swEvents.find(e => e.sentAt === sentAt), 60000);
  out('delivered-after-relaunch', ev ? { afterMs: ev.t - sentAt } : false);
  await c2.close(); }
server.close(); fs.rmSync(dir, { recursive: true, force: true });
