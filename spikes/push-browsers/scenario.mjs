// End-to-end scenario: subscribe, push with page open, push with page closed (10 latencies), oversize payload.
// Usage: node scenario.mjs <firefox|chromium> <headed|headless> [prefs]
import { firefox, chromium } from 'playwright';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { startHost, pushOnce, withTimeout } from './host.mjs';

const [browserName = 'firefox', mode = 'headless', prefsArg] = process.argv.slice(2);
const PORT = 4800, ORIGIN = `http://localhost:${PORT}`;
const out = (k, v) => console.log(`[${k}] ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const FIREFOX_PUSH_PREFS = {
  'dom.push.enabled': true,
  'dom.push.connection.enabled': true,
  'dom.push.serverURL': 'wss://push.services.mozilla.com/',
  'dom.serviceWorkers.enabled': true,
};

const engine = browserName === 'chromium' ? chromium : firefox;
const server = await startHost(PORT);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), `pw-push-${browserName}-`));
const opts = { headless: mode === 'headless' };
if (browserName === 'firefox' && prefsArg === 'prefs') opts.firefoxUserPrefs = FIREFOX_PUSH_PREFS;
out('config', { browserName, mode, prefs: prefsArg ?? 'default' });

let ctx;
try { ctx = await withTimeout(engine.launchPersistentContext(dir, opts), 60000, 'launch'); }
catch (e) { out('LAUNCH-FAILED', e.message.split('\n')[0]); server.close(); process.exit(2); }
try { await ctx.grantPermissions(['notifications'], { origin: ORIGIN }); } catch (e) { out('grant-permissions-unsupported', e.message.split('\n')[0]); }
out('browser-version', ctx.browser()?.version() ?? 'n/a');
const page = ctx.pages()[0] ?? await ctx.newPage();
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') out('page-console', m.text()); });
await page.goto(ORIGIN + '/');

let sub;
try {
  sub = await withTimeout(page.evaluate(() => window.subscribe('/', '/vapid/default', '/sw.js')), 120000, 'subscribe');
} catch (e) {
  out('SUBSCRIBE-FAILED', e.message.split('\n')[0]);
  await ctx.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); process.exit(3);
}
out('endpoint-host', new URL(sub.endpoint).host);
out('endpoint-prefix', sub.endpoint.slice(0, 48) + '...');
out('keys', { p256dh: sub.keys.p256dh.length, auth: sub.keys.auth.length });

// A brand-new subscription answers 410 for a few seconds (FCM registration), so pushes retry on 410 up to 15 s.
const pushSettled = async (...args) => {
  const t0 = Date.now();
  let r = await pushOnce(...args);
  while (r.status === 410 && Date.now() - t0 < 15000) { await new Promise(res => setTimeout(res, 500)); r = await pushOnce(...args); }
  return { ...r, attempts410Ms: Date.now() - t0 };
};
const results = {};
results.pageOpen = [];
for (let i = 0; i < 3; i++) results.pageOpen.push(await pushSettled('default', sub, { n: i }));
out('push-page-open', results.pageOpen);

await page.close();
results.pageClosed = [];
for (let i = 0; i < 10; i++) results.pageClosed.push(await pushSettled('default', sub, { n: i }));
out('push-page-closed', results.pageClosed);
const lat = results.pageClosed.map(r => r.latencyMs).filter(x => x != null).sort((a, b) => a - b);
out('page-closed-latency-ms', { sorted: lat, median: lat[Math.floor(lat.length / 2)] ?? null, count: lat.length });

out('payload-3993', await pushOnce('default', sub, { pad: 'x'.repeat(3993 - 60) }));
out('ttl0', await pushOnce('default', sub, {}, { TTL: 0 }));
out('urgency-very-low', await pushOnce('default', sub, {}, { TTL: 60, urgency: 'very-low' }));

await ctx.close();
server.close();
fs.rmSync(dir, { recursive: true, force: true });
out('done', 'ok');
