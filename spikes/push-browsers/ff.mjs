// Firefox (stock) over WebDriver BiDi with puppeteer-core: push scenario and multi-host.
// Usage: node ff.mjs <headed|headless> <single|multi>
import puppeteer from 'puppeteer-core';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import * as webpush from 'web-push';
import { startHost, state, vapidDetails, waitFor, pushOnce, withTimeout, keysFor } from './host.mjs';

const [mode = 'headless', which = 'single'] = process.argv.slice(2);
const PORT = which === 'multi' ? 4801 : 4800, ORIGIN = `http://localhost:${PORT}`;
const out = (k, v) => console.log(`[${k}] ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const server = await startHost(PORT);
for (const id of ['hostA', 'hostB']) keysFor(id);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-push-profile-'));
let browser;
const cleanup = async () => { try { await browser?.close(); } catch {} server.close(); fs.rmSync(profile, { recursive: true, force: true }); };
try {
  browser = await withTimeout(puppeteer.launch({
    browser: 'firefox', executablePath: '/Applications/Firefox.app/Contents/MacOS/firefox',
    headless: mode === 'headless', args: ['-profile', profile],
    extraPrefsFirefox: { 'permissions.default.desktop-notification': 1, 'dom.push.enabled': true, 'dom.push.connection.enabled': true, 'dom.webnotifications.enabled': true },
  }), 90000, 'launch');
} catch (e) { out('LAUNCH-FAILED', e.message.split('\n')[0]); await cleanup(); process.exit(2); }
out('config', { mode, which, version: await browser.version() });
let page = await browser.newPage();
page.on('console', m => { if (['error', 'warn', 'warning'].includes(m.type())) out('page-console', m.text()); });
await page.goto(ORIGIN + '/');
out('notification-permission', await page.evaluate(() => Notification.permission));

const subscribe = (scope, key, sw) => withTimeout(page.evaluate((a, b, c) => window.subscribe(a, b, c), scope, key, sw), 120000, 'subscribe');
const settled = async (...args) => {
  const t0 = Date.now(); let r = await pushOnce(...args);
  while (r.status === 410 && Date.now() - t0 < 15000) { await new Promise(res => setTimeout(res, 500)); r = await pushOnce(...args); }
  return { ...r, settleMs: Date.now() - t0 };
};
const stats = rows => { const l = rows.map(r => r.latencyMs).filter(x => x != null).sort((a, b) => a - b); return { sorted: l, median: l[Math.floor(l.length / 2)] ?? null, ok: l.length }; };

try {
  if (which === 'single') {
    let sub;
    try { sub = await subscribe('/', '/vapid/default', '/sw.js'); } catch (e) { out('SUBSCRIBE-FAILED', e.message.split('\n')[0]); throw e; }
    out('endpoint-host', new URL(sub.endpoint).host);
    out('keys', { p256dh: sub.keys.p256dh.length, auth: sub.keys.auth.length });
    const open = []; for (let i = 0; i < 10; i++) open.push(await settled('default', sub, { n: i }));
    out('push-page-open', open); out('latency-page-open', stats(open));
    await page.close();
    out('pages-after-close', (await browser.pages()).length);
    const closed = []; for (let i = 0; i < 10; i++) closed.push(await settled('default', sub, { n: i }));
    out('push-page-closed', closed); out('latency-page-closed', stats(closed));
    for (const n of [3993, 3994]) out('payload-' + n, await pushOnce('default', sub, { pad: 'x'.repeat(n - 60) }));
    // exact byte size: web-push encrypts the stringified payload; JSON overhead measured below
    const raw = async len => { const n = state.swEvents.length;
      try { const r = await webpush.sendNotification(sub, 'x'.repeat(len), { vapidDetails: vapidDetails('default') });
        const ev = await waitFor(() => state.swEvents.slice(n).find(e => e.len === len), 8000); return { status: r.statusCode, swReceivedLen: ev?.len ?? null }; }
      catch (e) { return { status: e.statusCode ?? null, error: (e.body || e.message || '').trim().slice(0, 160) }; } };
    for (const n of [3993, 3994, 4078, 4079]) out('raw-bytes-' + n, await raw(n));
    out('ttl0', await pushOnce('default', sub, {}, { TTL: 0 }));
    out('urgency-very-low', await pushOnce('default', sub, {}, { TTL: 60, urgency: 'very-low' }));
    await page.close().catch(() => {});
    page = await browser.newPage(); await page.goto(ORIGIN + '/');
    out('unsubscribe-then-push', await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('/'); return await (await r.pushManager.getSubscription()).unsubscribe(); }));
    out('push-after-unsubscribe', await pushOnce('default', sub, {}));
    const bad = { ...sub, endpoint: sub.endpoint.slice(0, -4) + 'AAAA' };
    out('invalid-endpoint-tampered', await pushOnce('default', bad, {}));
    out('wrong-key', await pushOnce('hostA', sub, {}));
  } else {
    const subs = {};
    for (const id of ['hostA', 'hostB']) {
      try { subs[id] = await subscribe(`/push/${id}/`, `/vapid/${id}`, `/push/${id}/sw.js`); out('subscribed-' + id, { host: new URL(subs[id].endpoint).host, tail: subs[id].endpoint.slice(-12) }); }
      catch (e) { out('SUBSCRIBE-FAILED-' + id, e.message.split('\n')[0]); }
    }
    out('registrations', await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => r.scope)));
    out('distinct-endpoints', subs.hostA && subs.hostB ? subs.hostA.endpoint !== subs.hostB.endpoint : 'n/a');
    out('second-key-same-registration', await page.evaluate(async () => {
      try { const reg = await navigator.serviceWorker.getRegistration('/push/hostA/'); const key = await (await fetch('/vapid/hostB')).text(); await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: window.b64(key) }); return 'accepted'; }
      catch (e) { return `${e.name}: ${e.message.slice(0, 140)}`; }
    }));
    const run = async tag => { const rows = [];
      for (const id of ['hostA', 'hostB']) if (subs[id]) for (let i = 0; i < 2; i++) rows.push({ tag: `${tag}-${i}`, signer: id, sub: id, ...(await settled(id, subs[id], { n: i })) });
      if (subs.hostA && subs.hostB) rows.push({ tag: tag + '-cross', signer: 'hostB', sub: 'hostA', ...(await pushOnce('hostB', subs.hostA, {})) });
      return rows; };
    out('pushes-page-open', await run('open'));
    await page.close();
    out('pushes-page-closed', await run('closed'));
  }
} catch (e) { out('ERROR', e.message); }
await cleanup();
out('done', 'ok');
