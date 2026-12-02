// Drives iOS Safari in a simulator through the cases. Usage: DEVICE=<udid> node run.mjs [basic|hmr|cross|background] ...
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startAll } from './servers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DEVICE = process.env.DEVICE ?? 'booted';
const TAG = process.env.TAG ?? 'ios';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sim = (...a) => execFileSync('xcrun', ['simctl', ...a], { encoding: 'utf8' });
const shot = (name) => { const f = path.join(here, 'shots', `${TAG}-${name}.png`); sim('io', DEVICE, 'screenshot', '--type=jpeg', f.replace('.png', '.jpg')); };

const APP = 'http://app.x.localhost:4700';
const SAME = 'http://preview.x.localhost:4701';
const CROSS = 'http://preview.y.localhost:4701';
const CASES = {
  basic: { preview: SAME, case: 'basic' },
  hmr: { preview: SAME, case: 'hmr' },
  cross: { preview: CROSS, case: 'hmr' },
  background: { preview: SAME, case: 'background' },
  tls_same: { app: 'https://app.127.0.0.1.nip.io:4700', preview: 'https://preview.127.0.0.1.nip.io:4701', case: 'hmr', cookieDomain: '127.0.0.1.nip.io' },
  tls_cross: { app: 'https://app.127.0.0.1.nip.io:4700', preview: 'https://preview.127.0.0.1.sslip.io:4701', case: 'hmr', cookieDomain: '127.0.0.1.nip.io' },
  tls_background: { app: 'https://app.127.0.0.1.nip.io:4700', preview: 'https://preview.127.0.0.1.nip.io:4701', case: 'background', cookieDomain: '127.0.0.1.nip.io' },
  ...JSON.parse(process.env.EXTRA ?? '{}'),
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['basic'];
const all = await startAll();
const out = {};
try {
  for (const name of names) {
    const c = CASES[name];
    const run = `${name}-${Date.now()}`;
    const url = `${c.app ?? APP}/case.html?run=${run}&case=${c.case}&preview=${encodeURIComponent(c.preview)}&cookieDomain=${c.cookieDomain ?? 'x.localhost'}${c.qs ?? ''}&t=${Date.now()}`;
    console.log('OPEN', url);
    try { sim('terminate', DEVICE, 'com.apple.mobilesafari'); } catch {}
    try { sim('launch', DEVICE, 'com.apple.mobilesafari'); } catch {}
    sim('openurl', DEVICE, url);
    const has = (stage) => all.results.some((r) => r.run === run && r.stage === stage);
    let shotRendered = false, bg = false;
    const deadline = Date.now() + (c.case === 'background' ? 240000 : 60000);
    while (Date.now() < deadline && !has('done') && !has('render-timeout') && !has('error')) {
      await sleep(300);
      if (!shotRendered && has('rendered')) { shotRendered = true; await sleep(500); shot(`${name}-rendered`); }
      if (c.case === 'background' && !bg && has('wait-background')) {
        bg = true; await sleep(1000);
        const wait = Number(process.env.BG_SECONDS ?? 20);
        sim('launch', DEVICE, 'com.apple.Preferences'); shot(`${name}-settings`);
        await sleep(wait * 1000);
        sim('launch', DEVICE, 'com.apple.mobilesafari'); await sleep(2000); shot(`${name}-back`);
      }
    }
    await sleep(500); shot(`${name}-final`);
    out[name] = all.results.filter((r) => r.run === run);
    out[name + '-previewLog'] = all.host.stats.previewLog.slice(-12);
    console.log('--- ', name, JSON.stringify(out[name].map((r) => r.stage)));
  }
  out.hostIce = all.host.stats.ice; out.wsEvents = all.host.stats.wsEvents; out.dcEvents = all.host.stats.dcEvents; out.all = all.results.map(({ ua, href, ...r }) => r);
  out.hostStats = { reqs: all.host.stats.reqs, wsOpened: all.host.stats.wsOpened, labels: all.host.stats.labels, previewLeaks: all.host.stats.previewLeaks, bytesDown: all.host.stats.bytesDown };
} finally {
  await all.stop();
  fs.writeFileSync(path.join(here, `results-${TAG}.json`), JSON.stringify(out, null, 1));
}
process.exit(0);
