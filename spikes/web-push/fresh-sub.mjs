// Measures how long a brand-new subscription answers 410 before FCM accepts it.
import { chromium } from 'playwright'; import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { startHost, webpush } from './host.mjs';
const server = await startHost(4211); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-fresh-'));
const ctx = await chromium.launchPersistentContext(dir, { headless: false, permissions: ['notifications'] });
const page = await ctx.newPage(); await page.goto('http://localhost:4211/');
for (let run = 0; run < 3; run++) {
  const scope = `/scope/r${run}/`;
  console.log('subscribing', scope); const t0 = Date.now();
  const sub = await page.evaluate(([s]) => window.subscribe(s, '/vapid', s + 'sw.js'), [scope]);
  const tSub = Date.now() - t0; let codes = []; const t1 = Date.now();
  while (Date.now() - t1 < 30000) {
    try { await webpush.sendNotification(sub, '{}', { TTL: 0 }); codes.push(201); break; } catch (e) { codes.push(e.statusCode); await new Promise(r => setTimeout(r, 500)); }
  }
  console.log(JSON.stringify({ run, subscribeMs: tSub, msUntilAccepted: Date.now() - t1, codes: codes.join(',') }));
}
await ctx.close(); server.close(); fs.rmSync(dir, { recursive: true, force: true });
