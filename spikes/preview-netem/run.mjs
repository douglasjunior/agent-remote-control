// Re-runs the remote-preview measurements under real netem shaping (see README).
import { chromium, webkit } from 'playwright';
import { spawn, execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHost } from './host.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sample = path.join(here, 'sample-app');
const APP = 'http://localhost:4100';
const PREV = 'http://localhost:4101';
const viteBin = path.join(sample, 'node_modules/vite/bin/vite.js');
const DEV = 4150, BUNDLED = 4151;
// name, rtt ms, jitter ms, rate Mbit (0 = unlimited), loss % (every value applies per direction; delay is rtt/2 per direction)
const PROFILES = {
  none: [0, 0, 0, 0],
  wifi: [20, 0, 50, 0],
  '4g': [60, 10, 20, 0.5],
  poor4g: [150, 30, 5, 2],
  '3g': [300, 0, 1.5, 1],
  // controls: same as above with the loss removed
  '4g-noloss': [60, 10, 20, 0],
  'poor4g-noloss': [150, 30, 5, 0],
  '3g-noloss': [300, 0, 1.5, 0],
  '4g-nojitter': [60, 0, 20, 0.5],
  '4g-nojitter-noloss': [60, 0, 20, 0],
  'poor4g-nojitter': [150, 0, 5, 2],
  'poor4g-nojitter-noloss': [150, 0, 5, 0],
};
const N = Number(process.env.N ?? 3);
const ONLY = process.env.ONLY?.split(',');
const WHICH = process.env.PROFILES?.split(',') ?? Object.keys(PROFILES).filter((p) => !p.includes('-no'));
const GZIPS = (process.env.GZIP ?? '0,1').split(',').map(Number);
const PARTS = (process.env.PARTS ?? 'load,hmr').split(',');
const LOAD_TIMEOUT = Number(process.env.LOAD_TIMEOUT ?? 180000);
const OUT = process.env.OUT ?? '/out/results.json';
const results = { env: { node: process.version, date: new Date().toISOString(), N }, profiles: PROFILES, notes: [], data: {} };
const kids = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : null; };
const median = (a) => pct(a, 0.5);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

function spawnProc(cmd, args, cwd) {
  const p = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  kids.push(p);
  p.output = '';
  p.stdout.on('data', (d) => (p.output += d));
  p.stderr.on('data', (d) => (p.output += d));
  return p;
}
async function waitFor(fn, ms, what) {
  const t = Date.now();
  while (Date.now() - t < ms) { try { if (await fn()) return; } catch {} await sleep(100); }
  throw new Error('timeout waiting for ' + what);
}
const portUp = (port) => fetch(`http://127.0.0.1:${port}/`).then((r) => r.status < 500).catch(() => false);

// Browsers are started through a wrapper that enters the browser network namespace.
function wrapper(bt) {
  const f = `/tmp/${bt.name()}-ns.sh`;
  fs.writeFileSync(f, `#!/bin/sh\nexec /usr/local/bin/in-browser-ns ${bt.executablePath()} "$@"\n`, { mode: 0o755 });
  return f;
}
const wrappers = new Map();

async function session(bt) {
  if (!wrappers.has(bt)) wrappers.set(bt, wrapper(bt));
  const browser = await bt.launch({ executablePath: wrappers.get(bt), args: bt === chromium ? ['--disable-features=WebRtcHideLocalIpsWithMdns'] : [] });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 200)); });
  await page.goto(APP + '/');
  const conn = await page.evaluate(() => window.arcTest.connect());
  return { browser, ctx, page, conn, errors, close: () => browser.close() };
}

async function load(s, host, { mode, gzip }) {
  host.state.target = mode === 'bundled' ? BUNDLED : DEV;
  host.state.gzip = !!gzip;
  const before = { ...host.stats };
  await s.page.evaluate(() => window.arcTest.pingStart(200));
  await sleep(1100);
  const idle = await s.page.evaluate(() => window.arcTest.pingStop());
  await s.page.evaluate(() => window.arcTest.pingStart(100));
  const src = `${PREV}/__arc/boot.html?app=${encodeURIComponent(APP)}&cache=1`;
  await s.page.evaluate(([src, po]) => { window.__boot = null; window.arcTest.mountIframe(src, po); }, [src, PREV]);
  let ok = true;
  try { await s.page.waitForFunction(() => window.__readyEpoch, null, { timeout: LOAD_TIMEOUT, polling: 20 }); } catch { ok = false; }
  const t0 = await s.page.evaluate(() => window.arcTest.t0);
  const ready = ok ? (await s.page.evaluate(() => window.__readyEpoch)) - t0 : null;
  const pings = await s.page.evaluate(() => window.arcTest.pingStop());
  const boot = await s.page.evaluate(() => window.__boot);
  return {
    ok, ms: ready && Math.round(ready), requests: host.stats.reqs - before.reqs, kbDown: Math.round((host.stats.bytesDown - before.bytesDown) / 1024),
    bootMs: boot?.ms && Math.round(boot.ms), pingIdle: median(idle), pingLoadMedian: median(pings), pingLoadP95: pct(pings, 0.95), pingLoadMax: pings.length ? Math.max(...pings) : null, pingN: pings.length,
  };
}

function summarize(runs) {
  const okRuns = runs.filter((r) => r.ok);
  const m = (k) => median(okRuns.map((r) => r[k]).filter((x) => x != null));
  return { n: runs.length, ok: okRuns.length, medianMs: m('ms'), allMs: okRuns.map((r) => r.ms), requests: m('requests'), kbDown: m('kbDown'), bootMs: m('bootMs'), pingIdle: m('pingIdle'), pingLoadMedian: m('pingLoadMedian'), pingLoadP95: m('pingLoadP95'), pingLoadMax: m('pingLoadMax') };
}

async function hmr(bt, host, gzip) {
  const file = path.join(sample, 'src/Home.jsx');
  const orig = fs.readFileSync(file, 'utf8').replace(/HMR-VERSION-[^<]*</, 'HMR-VERSION-0<');
  fs.writeFileSync(file, orig);
  try {
    const s = await session(bt);
    const r = await load(s, host, { mode: 'dev', gzip });
    if (!r.ok) { await s.close(); return { error: 'load failed' }; }
    const frame = s.page.frames().find((f) => f.url().startsWith(PREV));
    const times = [];
    let cur = 'HMR-VERSION-0';
    for (let k = 1; k <= 5; k++) {
      const next = `HMR-VERSION-${k}-${gzip}`;
      const p = frame.evaluate((exp) => new Promise((res) => {
        const chk = () => document.getElementById('hmr-text')?.textContent === exp;
        if (chk()) return res(Date.now());
        const mo = new MutationObserver(() => { if (chk()) { mo.disconnect(); res(Date.now()); } });
        mo.observe(document.body, { subtree: true, childList: true, characterData: true });
        setTimeout(() => res(-1), 20000);
      }), next);
      await sleep(300);
      const tw = Date.now();
      fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(cur, next));
      cur = next;
      const td = await p;
      times.push(td < 0 ? null : td - tw);
      await sleep(500);
    }
    await s.close();
    const ok = times.filter((x) => x != null);
    return { medianMs: median(ok), allMs: times };
  } finally { fs.writeFileSync(file, orig); }
}

const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' });
function tcStats() {
  const pid = fs.readFileSync('/run/br.pid', 'utf8').trim();
  return { host: sh('tc', ['-s', 'qdisc', 'show', 'dev', 'veth-h']), browser: sh('nsenter', ['-t', pid, '-n', 'tc', '-s', 'qdisc', 'show', 'dev', 'veth-b']) };
}
const sha = promisify(execFile);
async function calibrate() {
  const c = {};
  try {
    const out = (await sha('ping', ['-c', '10', '-i', '0.2', '-q', '10.200.0.2'])).stdout;
    c.ping = out.split('\n').find((l) => l.includes('rtt')) ?? out;
  } catch (e) { c.ping = String(e.message).slice(0, 200); }
  try {
    c.curl2MB = (await sha('in-browser-ns', ['curl', '-s', '-o', '/dev/null', '--max-time', '120', '-w', '%{time_total}s %{speed_download}B/s', 'http://localhost:4100/blob.bin'])).stdout;
  } catch (e) { c.curl2MB = String(e.message).slice(0, 200); }
  return c;
}

async function main() {
  const dev = spawnProc(process.execPath, [viteBin], sample);
  const build = spawnProc(process.execPath, [viteBin, 'build', '--watch'], sample);
  await waitFor(() => portUp(DEV), 60000, 'vite dev');
  await waitFor(() => fs.existsSync(path.join(sample, 'dist/index.html')), 90000, 'vite build');
  const host = await startHost({ distDir: path.join(sample, 'dist') });
  try {
    for (const prof of WHICH) {
      const [rtt, jit, rate, loss] = PROFILES[prof];
      sh('/spike/scripts/shape.sh', [rtt, jit, rate, loss].map(String));
      const d = (results.data[prof] = { calibration: await calibrate() });
      log('profile', prof, JSON.stringify(d.calibration));
      for (const bt of [chromium, webkit]) {
        if (ONLY && !ONLY.includes(bt.name())) continue;
        const r = (d[bt.name()] = { load: {}, hmr: {} });
        for (const gzip of GZIPS) {
          if (PARTS.includes('load')) for (const mode of ['dev', 'bundled']) {
            const runs = [];
            for (let i = 0; i < N; i++) {
              const s = await session(bt);
              runs.push(await load(s, host, { mode, gzip }));
              if (!runs.at(-1).ok) results.notes.push(`${prof} ${bt.name()} ${mode} gzip=${gzip}: load failed; errors=${JSON.stringify(s.errors.slice(0, 3))}`);
              await s.close();
            }
            r.load[`${mode} gzip=${gzip}`] = { ...summarize(runs), runs };
            log(prof, bt.name(), mode, 'gzip', gzip, JSON.stringify(summarize(runs)));
          }
          if (PARTS.includes('hmr')) {
            r.hmr[`gzip=${gzip}`] = await hmr(bt, host, gzip);
            log(prof, bt.name(), 'hmr gzip', gzip, JSON.stringify(r.hmr[`gzip=${gzip}`]));
          }
        }
      }
      d.tc = tcStats();
      fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
    }
  } finally {
    fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
    await host.close();
  }
}
const stop = () => kids.forEach((k) => { try { k.kill('SIGKILL'); } catch {} });
process.on('exit', stop);
main().then(() => { stop(); process.exit(0); }).catch((e) => { console.error(e); stop(); process.exit(1); });
