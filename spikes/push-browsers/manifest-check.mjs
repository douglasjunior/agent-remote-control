// Installability of the hosted app's manifest in Chromium, for an app-wide manifest (scope /) and per-host manifests (scope /i/<id>/).
// Usage: node manifest-check.mjs [headed|headless]
import http from 'node:http'; import fs from 'node:fs'; import { chromium } from 'playwright';
import { withTimeout } from './host.mjs';

const mode = process.argv[2] || 'headless';
const PORT = 4802, ORIGIN = `http://localhost:${PORT}`;
const out = (k, v) => console.log(`[${k}] ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const STATIC = new URL('./static/', import.meta.url);
const appManifest = JSON.parse(fs.readFileSync(new URL('manifest.webmanifest', STATIC), 'utf8'));

function hostManifest(id, bad) {
  const base = `/i/${id}/`;
  return {
    ...appManifest,
    id: base,
    name: `Agent Remote Control (${id})`,
    short_name: id,
    start_url: bad ? '/' : base,
    scope: base,
  };
}

function page({ manifest, sw, push }) {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ARC</title>${manifest ? `<link rel="manifest" href="${manifest}">` : ''}<body>ARC
<script>
window.__bip = false; window.addEventListener('beforeinstallprompt', () => { window.__bip = true; });
window.__regs = [];
const tasks = [];
${sw ? `tasks.push(navigator.serviceWorker.register('${sw.url}', { scope: '${sw.scope}' }).then(async r => { for (let i = 0; i < 200 && !r.active; i++) await new Promise(x => setTimeout(x, 50)); window.__regs.push(r.scope); }));` : ''}
${push ? `tasks.push(navigator.serviceWorker.register('/push/${push}/sw.js', { scope: '/push/${push}/' }).then(async r => { for (let i = 0; i < 200 && !r.active; i++) await new Promise(x => setTimeout(x, 50)); window.__regs.push(r.scope); }));` : ''}
window.__ready = Promise.allSettled(tasks);
</script>`;
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, ORIGIN);
  const send = (type, body, headers = {}) => { res.writeHead(200, { 'content-type': type, ...headers }); res.end(body); };
  const file = (name, type, headers) => send(type, fs.readFileSync(new URL(name, STATIC)), headers);
  if (u.pathname === '/manifest.webmanifest') return send('application/manifest+json', JSON.stringify(appManifest));
  let m = u.pathname.match(/^\/i\/([\w-]+)\/manifest\.webmanifest$/);
  if (m) return send('application/manifest+json', JSON.stringify(hostManifest(m[1], u.searchParams.has('bad'))));
  if (u.pathname === '/icons/icon-192.png') return file('icons/icon-192.png', 'image/png');
  if (u.pathname === '/icons/icon-512.png') return file('icons/icon-512.png', 'image/png');
  if (u.pathname === '/app-sw.js') return file('app-sw.js', 'text/javascript');
  m = u.pathname.match(/^\/push\/([\w-]+)\/sw\.js$/);
  if (m) return file('../sw.js', 'text/javascript', { 'service-worker-allowed': `/push/${m[1]}/` });
  if (u.pathname === '/') return send('text/html', page({ manifest: '/manifest.webmanifest', sw: { url: '/app-sw.js', scope: '/' }, push: u.searchParams.get('push') }));
  m = u.pathname.match(/^\/i\/([\w-]+)\/?$/);
  if (m) {
    const bad = u.searchParams.has('bad');
    return send('text/html', page({
      manifest: `/i/${m[1]}/manifest.webmanifest${bad ? '?bad' : ''}`,
      sw: u.searchParams.has('nosw') ? null : { url: '/app-sw.js', scope: '/' },
      push: u.searchParams.get('push'),
    }));
  }
  res.writeHead(404); res.end();
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));

const browser = await withTimeout(chromium.launch({ headless: mode === 'headless' }), 60000, 'launch');
const variants = [
  ['app-wide (scope /, sw /)', '/'],
  ['app-wide + push sw /push/hostA/', '/?push=hostA'],
  ['per-host (scope /i/hostA/, sw /)', '/i/hostA/'],
  ['per-host + push sw /push/hostA/', '/i/hostA/?push=hostA'],
  ['per-host without any sw', '/i/hostA/?nosw'],
  ['per-host start_url outside scope (negative control)', '/i/hostA/?bad'],
];
out('browser-version', browser.version());
for (const [label, p] of variants) {
  // A fresh context per variant: a service worker registered by one variant would otherwise control the next.
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Page.enable');
  const log = [];
  page.on('console', m => { if (m.type() === 'error') log.push(m.text()); });
  await page.goto(ORIGIN + p, { waitUntil: 'load' });
  await withTimeout(page.evaluate(() => window.__ready), 15000, 'sw ready').catch(() => {});
  await new Promise(r => setTimeout(r, 2500));
  const am = await cdp.send('Page.getAppManifest');
  const ie = await cdp.send('Page.getInstallabilityErrors');
  const icons = await cdp.send('Page.getManifestIcons').catch(e => ({ error: e.message }));
  const state = await page.evaluate(async () => ({
    beforeInstallPrompt: window.__bip,
    registrations: window.__regs,
    controlled: !!navigator.serviceWorker.controller,
  }));
  out(`variant: ${label}`, {
    manifestUrl: am.url,
    parseErrors: am.errors.map(e => e.message),
    installabilityErrors: ie.installabilityErrors.map(e => e.errorId + (e.errorArguments?.length ? ' ' + JSON.stringify(e.errorArguments.map(a => a.value)) : '')),
    primaryIcon: icons.primaryIcon ?? icons.error ?? null,
    ...state,
    consoleErrors: log.slice(0, 3),
  });
  if (p === '/' ) out('manifest-json', am.data?.slice(0, 400) ?? '');
  await ctx.close();
}
await browser.close();
server.close();
out('done', 'ok');
