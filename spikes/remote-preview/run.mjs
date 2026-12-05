import { chromium, webkit } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHost } from './host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sample = path.join(here, 'sample-app');
const APP = 'http://localhost:4100';
const PREV_SAME = 'http://localhost:4101';
const PREV_CROSS = 'http://127.0.0.1:4101';
const viteBin = path.join(sample, 'node_modules/vite/bin/vite.js');
const DEV = 4150, BUNDLED = 4151;
const RTTS = [0, 50, 100, 200];
const N = Number(process.env.N ?? 3);
const ONLY = process.env.ONLY?.split(',');
const results = { env: { node: process.version, date: new Date().toISOString() }, notes: [] };
const kids = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const log = (...a) => console.log(...a);

function spawnProc(cmd, args, cwd) {
  const p = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  kids.push(p);
  p.output = '';
  p.stdout.on('data', (d) => (p.output += d));
  p.stderr.on('data', (d) => (p.output += d));
  return p;
}
async function waitFor(fn, ms = 30000, what = '') {
  const t = Date.now();
  while (Date.now() - t < ms) { try { if (await fn()) return; } catch {} await sleep(100); }
  throw new Error('timeout waiting for ' + what);
}
const portUp = (port) => fetch(`http://127.0.0.1:${port}/`).then((r) => r.status < 500).catch(() => false);

async function session(browserType, { cdp = false } = {}) {
  const browser = await browserType.launch({ args: browserType === chromium ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [] });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  await page.goto(APP + '/');
  const conn = await page.evaluate(() => window.arcTest.connect());
  return { browser, ctx, page, conn, errors, close: () => browser.close() };
}

async function load(s, host, { mode, rtt = 0, previewOrigin = PREV_SAME, cache = 1, timeout = 60000 }) {
  host.state.rtt = rtt;
  host.state.target = mode.endsWith('bundled') ? BUNDLED : DEV;
  const before = { ...host.stats };
  const direct = mode.startsWith('direct');
  let reqCount = 0;
  const onReq = (r) => { if (/:(4150|4151)\//.test(r.url())) reqCount++; };
  if (direct) s.page.on('request', onReq);
  const src = direct ? `http://127.0.0.1:${mode.endsWith('bundled') ? BUNDLED : DEV}/` : `${previewOrigin}/__arc/boot.html?app=${encodeURIComponent(APP)}&cache=${cache}`;
  await s.page.evaluate(([src, po]) => { window.__boot = null; window.arcTest.mountIframe(src, po); }, [src, direct ? null : previewOrigin]);
  let ok = true;
  try { await s.page.waitForFunction(() => window.__readyEpoch, null, { timeout, polling: 20 }); } catch { ok = false; }
  const t0 = await s.page.evaluate(() => window.arcTest.t0);
  const ready = ok ? (await s.page.evaluate(() => window.__readyEpoch)) - t0 : null;
  s.page.off('request', onReq);
  const boot = await s.page.evaluate(() => window.__boot);
  return {
    ok, ms: ready && Math.round(ready), requests: direct ? reqCount : host.stats.reqs - before.reqs,
    kbDown: direct ? null : Math.round((host.stats.bytesDown - before.bytesDown) / 1024), boot,
  };
}

function summarize(runs) {
  const okRuns = runs.filter((r) => r.ok);
  return { n: runs.length, ok: okRuns.length, medianMs: median(okRuns.map((r) => r.ms)), allMs: okRuns.map((r) => r.ms), requests: median(okRuns.map((r) => r.requests)), kbDown: median(okRuns.map((r) => r.kbDown ?? 0)), boot: runs[0]?.boot };
}

async function loadScenarios(bt, host) {
  const out = {};
  const cases = [['direct-dev', 0], ['direct-bundled', 0]];
  for (const mode of ['tunnel-dev', 'tunnel-bundled']) for (const rtt of RTTS) cases.push([mode, rtt]);
  for (const [mode, rtt] of cases) {
    const runs = [];
    for (let i = 0; i < N; i++) {
      const s = await session(bt);
      runs.push(await load(s, host, { mode, rtt }));
      if (!runs.at(-1).ok) results.notes.push(`${bt.name()} ${mode} rtt=${rtt}: load failed; errors=${JSON.stringify(s.errors.slice(0, 3))}`);
      await s.close();
    }
    out[`cold ${mode} rtt=${rtt}`] = summarize(runs);
    log(bt.name(), 'cold', mode, rtt, JSON.stringify(out[`cold ${mode} rtt=${rtt}`]));
  }
  // warm: same context, iframe mounted a second time (SW registered, Cache API + HTTP cache filled)
  for (const [mode, rtt, cache] of [['direct-dev', 0, 1], ['tunnel-dev', 0, 1], ['tunnel-dev', 100, 1], ['tunnel-dev', 100, 0], ['tunnel-bundled', 100, 1], ['tunnel-bundled', 100, 0]]) {
    const runs = [];
    for (let i = 0; i < N; i++) {
      const s = await session(bt);
      await load(s, host, { mode, rtt, cache });
      runs.push(await load(s, host, { mode, rtt, cache }));
      await s.close();
    }
    const k = `warm ${mode} rtt=${rtt}${mode.startsWith('tunnel') ? ` swcache=${cache}` : ''}`;
    out[k] = summarize(runs);
    log(bt.name(), k, JSON.stringify(out[k]));
  }
  return out;
}

async function hmr(bt, host) {
  const file = path.join(sample, 'src/Home.jsx');
  const orig = fs.readFileSync(file, 'utf8').replace(/HMR-VERSION-[^<]*</, 'HMR-VERSION-0<');
  fs.writeFileSync(file, orig);
  const out = {};
  try {
    for (const [mode, rtt] of [['direct-dev', 0], ['tunnel-dev', 0], ['tunnel-dev', 100]]) {
      const s = await session(bt);
      const r = await load(s, host, { mode, rtt });
      if (!r.ok) { out[`${mode} rtt=${rtt}`] = { error: 'load failed' }; await s.close(); continue; }
      const frame = s.page.frames().find((f) => /:(4101|4150)\//.test(f.url()));
      const times = [];
      let cur = 'HMR-VERSION-0';
      for (let k = 1; k <= 5; k++) {
        const next = `HMR-VERSION-${k}-${mode}-${rtt}`;
        const tag = (x) => x;
        const p = frame.evaluate((exp) => new Promise((res) => {
          const chk = () => document.getElementById('hmr-text')?.textContent === exp;
          if (chk()) return res(Date.now());
          const mo = new MutationObserver(() => { if (chk()) { mo.disconnect(); res(Date.now()); } });
          mo.observe(document.body, { subtree: true, childList: true, characterData: true });
          setTimeout(() => res(-1), 15000);
        }), next);
        await sleep(150);
        const tw = Date.now();
        fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(cur, next));
        cur = next;
        const td = await p;
        times.push(td < 0 ? null : td - tw);
        await sleep(200);
      }
      const ok = times.filter((x) => x != null);
      out[`${mode} rtt=${rtt}`] = { medianMs: median(ok), allMs: times, wsOpened: host.stats.wsOpened };
      log(bt.name(), 'hmr', mode, rtt, JSON.stringify(out[`${mode} rtt=${rtt}`]));
      fs.writeFileSync(file, orig);
      await s.close();
      await sleep(500);
    }
  } finally { fs.writeFileSync(file, orig); }
  return out;
}

async function security(bt, host) {
  const s = await session(bt);
  const out = {};
  await s.page.evaluate(() => { localStorage.setItem('arc.accessToken.x', 'SECRET'); document.cookie = 'arc_sess=1; path=/'; });
  const r = await load(s, host, { mode: 'tunnel-dev', rtt: 0 });
  out.loaded = r; out.errors = s.errors.slice(0, 5);
  const frame = s.page.frames().find((f) => f.url().startsWith(PREV_SAME));
  out.inFrame = await frame.evaluate(() => {
    const t = (fn) => { try { return { value: String(fn()) }; } catch (e) { return { threw: e.name }; } };
    return {
      parentLocalStorage: t(() => parent.localStorage.getItem('arc.accessToken.x')),
      parentDocument: t(() => parent.document.title),
      ownLocalStorage: t(() => localStorage.getItem('arc.accessToken.x')),
      topLocation: t(() => top.location.href),
      cookie: t(() => document.cookie),
      shimInstalled: !!window.__arcShim,
    };
  });
  const base = await s.page.evaluate(() => window.arcTest.stats());
  // junk and protocol-looking messages from the app JS inside the preview (same origin as the preview)
  const inframe = await frame.evaluate(async () => {
    const send = (m, ports = []) => parent.postMessage(m, '*', ports);
    send({ evil: 1 }); send('str'); send({ arcPreview: 1, t: 'fetch' }); send({ arcPreview: 1, t: 'nope' });
    const ask = (path) => new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = (m) => res(m.data); send({ arcPreview: 1, t: 'fetch', req: { method: 'GET', path, headers: {} } }, [c.port2]); setTimeout(() => res('timeout'), 3000); });
    return { protocolRelative: await ask('//evil.example/x'), absolute: await ask('http://evil.example/x'), crlf: await ask('/a\r\nX: y'), badMethod: await ask('/') && 'n/a' };
  });
  out.fromPreviewAppJs = inframe;
  await sleep(300);
  const mid = await s.page.evaluate(() => window.arcTest.stats());
  // a different origin posting protocol messages to the parent
  await s.page.evaluate(() => { const f = document.createElement('iframe'); f.src = 'http://127.0.0.1:4101/__arc/evil.html'; document.body.appendChild(f); });
  await sleep(1000);
  const after = await s.page.evaluate(() => window.arcTest.stats());
  out.parentCounters = { base, afterAppJsJunk: mid, afterForeignOrigin: after, hostRejected: host.stats.rejected };
  out.previewServerLeaks = host.stats.previewLeaks;
  // sw restart (chromium only)
  if (bt === chromium) {
    const cdp = await s.ctx.newCDPSession(s.page);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await sleep(500);
    out.afterSwStop = await frame.evaluate(async () => { const r = await fetch('/src/main.jsx'); return { status: r.status, bytes: (await r.text()).length }; });
    await cdp.send('ServiceWorker.stopAllWorkers');
    // stop the worker while a request is in flight
    const inflight = frame.evaluate(async () => { try { const r = await fetch('/src/Home.jsx?inflight=' + Date.now()); return { status: r.status }; } catch (e) { return { threw: String(e) }; } });
    await sleep(2);
    await cdp.send('ServiceWorker.stopAllWorkers');
    out.inflightWhenSwStopped = await inflight;
  } else out.afterSwStop = 'not testable (no CDP in WebKit)';
  // functional: SPA navigation inside the iframe, reload
  await frame.evaluate(() => { location.href = '/about'; });
  await sleep(500);
  const f2 = s.page.frames().find((f) => f.url().startsWith(PREV_SAME));
  await f2.waitForFunction(() => document.body.innerText.includes('about'), null, { timeout: 8000 }).catch(() => {});
  out.navigateAbout = { url: f2.url(), text: (await f2.evaluate(() => document.body.innerText).catch((e) => String(e))).slice(0, 40), shim: await f2.evaluate(() => !!window.__arcShim).catch(() => null) };
  await s.close();
  return out;
}

async function crossSite(bt, host) {
  const s = await session(bt);
  const r = await load(s, host, { mode: 'tunnel-dev', rtt: 0, previewOrigin: PREV_CROSS, timeout: 20000 });
  const frame = s.page.frames().find((f) => f.url().startsWith(PREV_CROSS));
  const info = frame ? await frame.evaluate(async () => ({ controlled: !!navigator.serviceWorker?.controller, swApi: 'serviceWorker' in navigator, regs: (await navigator.serviceWorker?.getRegistrations?.().catch((e) => String(e)))?.length })).catch((e) => String(e)) : 'no frame';
  const out = { ...r, frameUrl: frame?.url(), info, errors: s.errors.slice(0, 4), leaks: host.stats.previewLeaks };
  // hmr over cross-site if loaded
  await s.close();
  return out;
}

async function main() {
  const dev = spawnProc(process.execPath, [viteBin], sample);
  const build = spawnProc(process.execPath, [viteBin, 'build', '--watch'], sample);
  await waitFor(() => portUp(DEV), 30000, 'vite dev');
  await waitFor(() => fs.existsSync(path.join(sample, 'dist/index.html')), 60000, 'vite build');
  const host = await startHost({ distDir: path.join(sample, 'dist') });
  try {
    for (const bt of [chromium, webkit]) {
      if (ONLY && !ONLY.includes(bt.name())) continue;
      const r = (results[bt.name()] = {});
      const s = await session(bt);
      r.connect = { ...s.conn, hostSawChannels: [...host.stats.labels], hostChannelAtMs: { ...host.stats.channelAt } };
      log(bt.name(), 'connect', JSON.stringify(r.connect));
      await s.close();
      const parts = (process.env.PARTS ?? 'security,cross,load,hmr').split(',');
      if (parts.includes('security')) { r.security = await security(bt, host); log(bt.name(), 'security', JSON.stringify(r.security, null, 1)); }
      if (parts.includes('cross')) { r.crossSite = await crossSite(bt, host); log(bt.name(), 'cross', JSON.stringify(r.crossSite)); }
      if (parts.includes('load')) r.load = await loadScenarios(bt, host);
      if (parts.includes('hmr')) r.hmr = await hmr(bt, host);
    }
    results.hostMaxBufferedBytes = host.stats.maxBuffered;
  } finally {
    fs.writeFileSync(path.join(here, process.env.OUT ?? 'results.json'), JSON.stringify(results, null, 2));
    await host.close();
  }
}
const stop = () => kids.forEach((k) => { try { k.kill('SIGKILL'); } catch {} });
process.on('exit', stop);
main().then(() => { stop(); process.exit(0); }).catch((e) => { console.error(e); stop(); process.exit(1); });
