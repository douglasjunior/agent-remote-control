// Browser side. Env: SIG, ENGINE (chromium|webkit), POLICY (all|relay), TURN_HOST, TURN_TRANSPORT (udp|tcp|none)
import { createHmac } from 'node:crypto';
import { chromium, webkit } from 'playwright';

const { SIG, ENGINE = 'chromium', POLICY = 'all', TURN_HOST, TURN_TRANSPORT = 'udp' } = process.env;
const username = `${Math.floor(Date.now() / 1000) + 3600}:spike-browser`;
const credential = createHmac('sha1', 'spike-secret').update(username).digest('base64');
const iceServers = [{ urls: `stun:${TURN_HOST}:3478` }];
if (TURN_TRANSPORT !== 'none') iceServers.push({ urls: `turn:${TURN_HOST}:3478?transport=${TURN_TRANSPORT}`, username, credential });

const browser = await (ENGINE === 'webkit' ? webkit : chromium).launch();
const page = await browser.newPage();
page.on('console', m => console.error('[page]', m.text()));
await page.goto(`${SIG}/page`);
await page.evaluate(cfg => window.setup(cfg), { iceServers, iceTransportPolicy: POLICY });
const out = { engine: ENGINE, policy: POLICY, turn: TURN_TRANSPORT };
try {
  await page.evaluate(() => window.connect(15000));
  out.connected = true;
  out.report = await page.evaluate(() => window.report());
  out.rttMs = await page.evaluate(() => window.rtt(9));
  out.probes = [];
  for (const kb of [256, 1024]) {
    await new Promise(r => setTimeout(r, 3000));
    out.probes.push(await page.evaluate(b => window.probe(b), kb * 1024));
  }
  await page.evaluate(() => window.bye());
  await new Promise(r => setTimeout(r, 500));
} catch (e) { out.connected = false; out.error = e.message; out.report = await page.evaluate(() => window.report()).catch(x => String(x)); out.sdp = await page.evaluate(() => pc.localDescription?.sdp.split('\n').filter(l => l.includes('candidate')).join('|')); }
console.log('RESULT ' + JSON.stringify(out));
await browser.close(); process.exit(0);
