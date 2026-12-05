// Usage: node relay-test.mjs <label> [blastSeconds]
// Needs coturn running (./run-coturn.sh). Host = node-datachannel in this process, browser = Playwright Chromium
// forced to relay candidates. Results are written to results/<label>.json.
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import nodeDataChannel from 'node-datachannel';
import { chromium } from 'playwright';

const root = path.dirname(new URL(import.meta.url).pathname);
const label = process.argv[2] ?? 'run';
const blastSecs = Number(process.argv[3] ?? 10);
const SECRET = 'spike-secret', PORT = 4400, CHUNK = 64 * 1024;
const username = `${Math.floor(Date.now() / 1000) + 3600}:spike-host`;
const credential = createHmac('sha1', SECRET).update(username).digest('base64');
const turnUrl = process.env.TURN_URL ?? 'turn:127.0.0.1:3478?transport=udp';

const chunk = Buffer.alloc(CHUNK, 0x61);
let high = 256 * 1024;

function wait(ch) {
  return new Promise(r => ch.onBufferedAmountLow(r));
}
// App-level window: at most `win` bytes sent but not yet acknowledged by the browser (0 = off).
let win = 0, sentTotal = 0, ackedTotal = 0, ackWaiter = null;
async function sendPaced(ch, buf) {
  await new Promise(setImmediate); // lets the event loop deliver incoming messages (pings, acks) between chunks
  while (win && sentTotal - ackedTotal > win) await new Promise(r => ackWaiter = r);
  sentTotal += buf.length;
  while (ch.bufferedAmount() > high) await new Promise(r => { ch.setBufferedAmountLowThreshold(high / 2); ch.onBufferedAmountLow(r); });
  ch.sendMessageBinary(buf);
}

function onChannel(ch) {
  if (ch.getLabel() === 'data') return;
  const data = channels.data;
  ch.onMessage(async raw => {
    const m = JSON.parse(raw);
    if (m.t === 'ping') ch.sendMessage(raw);
    if (m.t === 'ack') { ackedTotal = m.bytes; ackWaiter?.(); ackWaiter = null; }
    if (m.t === 'blast') {
      high = m.high ?? high; win = m.win ?? 0; sentTotal = 0; ackedTotal = 0;
      const end = Date.now() + m.ms; let sent = 0;
      const d = await dataReady;
      while (Date.now() < end) { await sendPaced(d, chunk); sent += CHUNK; }
      win = 0;
      ch.sendMessage(JSON.stringify({ t: 'blast-done', sent }));
    }
    if (m.t === 'get') queue = queue.then(async () => {
      const d = await dataReady; let left = m.size;
      do {
        const n = Math.min(left, CHUNK - 5); left -= n;
        const b = Buffer.alloc(5 + n, 0x62); b.writeUInt32BE(m.id, 0); b.writeUInt8(left === 0 ? 1 : 0, 4);
        await sendPaced(d, b);
      } while (left > 0);
    });
  });
}
const channels = {}; let queue = Promise.resolve(), resolveData;
const dataReady = new Promise(r => resolveData = r);

const pc = new nodeDataChannel.PeerConnection('h', { iceServers: [] });
const candidates = []; let answer, gathered;
const answerReady = new Promise(r => answer = r), gatherDone = new Promise(r => gathered = r);
pc.onLocalDescription(sdp => answer(sdp));
pc.onLocalCandidate((candidate, mid) => candidates.push({ candidate, mid }));
pc.onGatheringStateChange(s => s === 'complete' && gathered());
pc.onDataChannel(ch => { channels[ch.getLabel()] = ch; if (ch.getLabel() === 'data') resolveData(ch); onChannel(ch); });

const server = createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/offer') {
    let body = ''; for await (const c of req) body += c;
    pc.setRemoteDescription(JSON.parse(body).sdp, 'offer');
    const sdp = await answerReady; await Promise.race([gatherDone, new Promise(r => setTimeout(r, 3000))]);
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ sdp, candidates }));
  } else if (req.url.startsWith('/page')) {
    res.writeHead(200, { 'content-type': 'text/html' }).end(await readFile(path.join(root, 'page.html')));
  } else res.writeHead(404).end();
});
await new Promise(r => server.listen(PORT, '127.0.0.1', r));

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('console', m => console.log('[page]', m.text()));
await page.goto(`http://127.0.0.1:${PORT}/page?turn=${encodeURIComponent(turnUrl)}&u=${encodeURIComponent(username)}&c=${encodeURIComponent(credential)}`);
const pair = await page.evaluate(() => window.connect());
console.log('selected pair', pair);

const out = { label, pair, turnUrl };
const dump = await page.evaluate(() => window.dump());
out.candidates = dump;
// With iceTransportPolicy 'relay' the browser only ever sends through TURN; on macOS the Docker port forward NATs the
// relayed address, so Chromium reports the selected local candidate as prflx instead of relay.
out.relayAllocated = dump.some(c => c.type === 'local-candidate' && c.ct === 'relay');
console.log('relay local candidate allocated:', out.relayAllocated);

out.idlePings = await page.evaluate(() => window.pings(20, 100));
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const pct = (a, p) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))];
const summ = a => ({ n: a.length, mean: +mean(a).toFixed(1), p50: +pct(a, .5).toFixed(1), p95: +pct(a, .95).toFixed(1), max: +Math.max(...a).toFixed(1) });
console.log('idle ping ms', summ(out.idlePings));

out.blast = {};
const K = 1024;
for (const [name, high, win] of [['bufferedAmount 256KiB', 256 * K, 0], ['bufferedAmount 16KiB', 16 * K, 0], ['ack window 64KiB', 256 * K, 64 * K], ['ack window 16KiB', 256 * K, 16 * K]]) {
  const r = await page.evaluate(([s, h, w]) => window.blast(s * 1000, h, w), [blastSecs, high, win]);
  out.blast[name] = { ...r, pingSummary: summ(r.pingRtts) };
  console.log(`pings sent ${r.pingsSent} answered ${r.pingsAnswered}`);
  console.log(`blast ${name}: ${(r.bytesPerSec / 1024).toFixed(1)} KiB/s over ${r.secs.toFixed(1)}s; ping under load`, out.blast[name].pingSummary);
}

out.payload = {};
const sets = {};
for (const n of ['dev', 'build']) {
  const j = JSON.parse(await readFile(path.join(root, `results/app-${n}.json`), 'utf8'));
  sets[`${n}-raw`] = j.resources.map(r => r.bytes + r.headerBytes);
  sets[`${n}-gzip`] = j.resources.map(r => r.gzipBytes + r.headerBytes);
}
for (const [k, sizes] of Object.entries(sets)) {
  await new Promise(r => setTimeout(r, 4000));
  const r = await page.evaluate(([s, c]) => window.payload(s, c), [sizes, 6]);
  out.payload[k] = { requests: sizes.length, payloadBytes: sizes.reduce((a, b) => a + b, 0), ...r };
  console.log(`payload ${k}: ${sizes.length} req, ${(out.payload[k].payloadBytes / 1024).toFixed(0)} KiB in ${r.secs.toFixed(2)}s (${(r.bytesPerSec / 1024).toFixed(1)} KiB/s)`);
}
await writeFile(path.join(root, `results/${label}.json`), JSON.stringify(out, null, 1));
await browser.close(); server.close(); pc.close(); nodeDataChannel.cleanup();
process.exit(0);
