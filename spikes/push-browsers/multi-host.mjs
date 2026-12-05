// Two hosts on one origin: one service worker registration per host scope, each with its own VAPID key.
// Usage: node multi-host.mjs <firefox|chromium> <headed|headless> [prefs]
import { firefox, chromium } from 'playwright';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { startHost, pushOnce, withTimeout, keysFor } from './host.mjs';

const [browserName = 'chromium', mode = 'headed', prefsArg] = process.argv.slice(2);
const PORT = 4801, ORIGIN = `http://localhost:${PORT}`;
const out = (k, v) => console.log(`[${k}] ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const FIREFOX_PUSH_PREFS = { 'dom.push.enabled': true, 'dom.push.connection.enabled': true, 'dom.push.serverURL': 'wss://push.services.mozilla.com/', 'dom.serviceWorkers.enabled': true };

const engine = browserName === 'firefox' ? firefox : chromium;
const server = await startHost(PORT);
for (const id of ['hostA', 'hostB']) keysFor(id);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), `pw-multi-${browserName}-`));
const opts = { headless: mode === 'headless' };
if (browserName === 'firefox' && prefsArg === 'prefs') opts.firefoxUserPrefs = FIREFOX_PUSH_PREFS;
out('config', { browserName, mode, prefs: prefsArg ?? 'default' });

let ctx;
try { ctx = await withTimeout(engine.launchPersistentContext(dir, opts), 60000, 'launch'); }
catch (e) { out('LAUNCH-FAILED', e.message.split('\n')[0]); server.close(); process.exit(2); }
try { await ctx.grantPermissions(['notifications'], { origin: ORIGIN }); } catch (e) { out('grant-permissions-unsupported', e.message.split('\n')[0]); }
const page = ctx.pages()[0] ?? await ctx.newPage();
await page.goto(ORIGIN + '/');

const subscribeHost = (id) => withTimeout(page.evaluate(([id]) => window.subscribe(`/push/${id}/`, `/vapid/${id}`, `/push/${id}/sw.js`), [id]), 120000, `subscribe ${id}`);
const subs = {};
for (const id of ['hostA', 'hostB']) {
  try { subs[id] = await subscribeHost(id); out('subscribed-' + id, { endpointHost: new URL(subs[id].endpoint).host, tail: subs[id].endpoint.slice(-12) }); }
  catch (e) { out('SUBSCRIBE-FAILED-' + id, e.message.split('\n')[0]); }
}
out('registrations', await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map(r => r.scope)));
out('distinct-endpoints', subs.hostA && subs.hostB ? subs.hostA.endpoint !== subs.hostB.endpoint : 'n/a');

// A second VAPID key on the same registration (hostA scope) must be refused.
out('second-key-same-registration', await page.evaluate(async () => {
  try {
    const reg = await navigator.serviceWorker.getRegistration('/push/hostA/');
    const key = await (await fetch('/vapid/hostB')).text();
    await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: window.b64(key) });
    return 'accepted';
  } catch (e) { return `${e.name}: ${e.message.slice(0, 140)}`; }
}));

const pushTo = async (label, id, sub, signer) => {
  const r = await pushOnce(signer, sub, { n: label });
  return { label, signer, sub: id, ...r };
};
const runPushes = async (tag) => {
  const rows = [];
  for (const id of ['hostA', 'hostB']) {
    if (!subs[id]) continue;
    for (let i = 0; i < 2; i++) rows.push(await pushTo(`${tag}-${i}`, id, subs[id], id));
  }
  if (subs.hostA && subs.hostB) rows.push(await pushTo(`${tag}-cross`, 'hostA', subs.hostA, 'hostB'));
  return rows;
};
out('pushes-page-open', await runPushes('open'));
await page.close();
out('pushes-page-closed', await runPushes('closed'));

await ctx.close();
server.close();
fs.rmSync(dir, { recursive: true, force: true });
out('done', 'ok');
