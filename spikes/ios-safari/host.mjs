// Host side: app-origin server + signaling + WebRTC + replay of tunnelled requests against the local dev server.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodeDataChannel from 'node-datachannel';
import WebSocket from 'ws';
import { T, CHUNK, WINDOW, enc, encJson, encText, dec, parseJson, text } from './web/proto.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const tlsOptions = process.env.TLS ? { key: fs.readFileSync(path.join(here, 'certs/leaf.key')), cert: fs.readFileSync(path.join(here, 'certs/leaf.pem')) } : null;
export const createServer = (h) => (tlsOptions ? https.createServer(tlsOptions, h) : http.createServer(h));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'content-length', 'content-encoding', 'upgrade']);
const HIGH = 1024 * 1024;
const LOW = 256 * 1024;

function serveStatic(dir, urlPath, res, extra = {}) {
  if (process.env.LOG_REQ) console.log('STATIC', urlPath);
  const rel = path.normalize(decodeURIComponent(urlPath)).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(dir, rel);
  if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404, extra).end('not found'); return; }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream', ...extra });
  fs.createReadStream(file).pipe(res);
}

export async function startHost({ appPort = 4100, previewPort = 4101, devPort = 4150, bundledPort = 4151, distDir }) {
  const state = { rtt: 0, target: devPort };
  const stats = { reqs: 0, bytesDown: 0, bytesUp: 0, wsOpened: 0, rejected: 0, labels: [], channelAt: {}, previewLeaks: 0, previewSwFetches: 0, maxBuffered: 0, serverFrames: 0, previewLog: [], ice: [], wsEvents: [], dcEvents: [] };
  const peers = [];

  function makeLink(ch) {
    const q = [];
    const waiters = [];
    let handler = () => {};
    const half = () => state.rtt / 2;
    const pump = () => {
      while (q.length && ch.isOpen() && ch.bufferedAmount() < HIGH) {
        const f = q.shift();
        ch.sendMessageBinary(Buffer.from(f.buffer, f.byteOffset, f.byteLength));
        stats.maxBuffered = Math.max(stats.maxBuffered, ch.bufferedAmount());
      }
      if (q.length < 32) while (waiters.length) waiters.shift()();
    };
    ch.setBufferedAmountLowThreshold(LOW);
    ch.onBufferedAmountLow(pump);
    ch.onMessage((m) => {
      if (typeof m === 'string') return;
      const b = Buffer.from(m);
      stats.bytesUp += b.length;
      const f = dec(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
      if (half() > 0) setTimeout(() => handler(f), half()); else handler(f);
    });
    return {
      onFrame: (h) => { handler = h; },
      send(f) { stats.serverFrames++; const go = () => { q.push(f); pump(); }; if (half() > 0) setTimeout(go, half()); else go(); },
      room: () => (q.length < 32 ? Promise.resolve() : new Promise((r) => waiters.push(r))),
    };
  }

  function previewChannel(ch) {
    const link = makeLink(ch);
    const reqs = new Map();
    const wss = new Map();
    const err = (id, status, message) => link.send(encJson(T.ERR, id, { status, message }));
    const validPath = (p) => typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && !/[\r\n]/.test(p);

    function run(id, r) {
      const headers = {};
      for (const [k, v] of Object.entries(r.head.headers ?? {})) {
        if (!['host', 'connection', 'content-length', 'accept-encoding'].includes(k.toLowerCase())) headers[k] = v;
      }
      headers['accept-encoding'] = 'identity';
      const body = Buffer.concat(r.body);
      if (body.length) headers['content-length'] = String(body.length);
      const up = http.request({ host: '127.0.0.1', port: state.target, method: r.head.method, path: r.head.path, headers, signal: r.abort.signal }, async (res) => {
        const h = {};
        for (const [k, v] of Object.entries(res.headers)) if (!HOP.has(k)) h[k] = v;
        link.send(encJson(T.RES_HEAD, id, { status: res.statusCode, headers: h }));
        try {
          for await (const chunk of res) {
            for (let o = 0; o < chunk.length; o += CHUNK) {
              const part = chunk.subarray(o, o + CHUNK);
              while (r.sent - r.acked >= WINDOW && !r.abort.signal.aborted) await new Promise((ok) => { r.wake = ok; });
              if (r.abort.signal.aborted) return;
              await link.room();
              r.sent += part.length;
              stats.bytesDown += part.length;
              link.send(enc(T.RES_BODY, id, part));
            }
          }
          link.send(enc(T.RES_END, id));
        } catch (e) { if (!r.abort.signal.aborted) err(id, 502, String(e)); }
        reqs.delete(id);
      });
      up.on('error', (e) => { if (!r.abort.signal.aborted) err(id, 502, String(e)); reqs.delete(id); });
      up.end(body);
    }

    ch.onClosed(() => { stats.dcEvents.push({ at: Date.now(), ev: 'closed', label: ch.getLabel() }); for (const ws of wss.values()) ws.terminate(); for (const r of reqs.values()) r.abort.abort(); wss.clear(); reqs.clear(); });
    link.onFrame((f) => {
      switch (f.type) {
        case T.REQ: {
          let head;
          try { head = parseJson(f.payload); } catch { stats.rejected++; return err(f.id, 400, 'bad head'); }
          if (!validPath(head.path) || typeof head.method !== 'string' || !/^[A-Z]+$/.test(head.method)) { stats.rejected++; return err(f.id, 400, 'bad path'); }
          stats.reqs++;
          const r = { head, body: [], sent: 0, acked: 0, wake: null, abort: new AbortController() };
          reqs.set(f.id, r);
          if (!head.hasBody) run(f.id, r);
          break;
        }
        case T.REQ_BODY: reqs.get(f.id)?.body.push(Buffer.from(f.payload)); break;
        case T.REQ_END: { const r = reqs.get(f.id); if (r) run(f.id, r); break; }
        case T.ACK: { const r = reqs.get(f.id); if (r) { r.acked += new DataView(f.payload.buffer, f.payload.byteOffset).getUint32(0); r.wake?.(); } break; }
        case T.CANCEL: { const r = reqs.get(f.id); if (r) { r.abort.abort(); r.wake?.(); reqs.delete(f.id); } break; }
        case T.WS_OPEN: {
          const { path: p, protocols } = parseJson(f.payload);
          if (!validPath(p)) { stats.rejected++; return link.send(encJson(T.WS_CLOSE, f.id, { code: 1008, reason: 'bad path' })); }
          stats.wsOpened++;
          const ws = new WebSocket(`ws://127.0.0.1:${state.target}${p}`, protocols ?? []);
          wss.set(f.id, ws);
          const wl = (ev, x = {}) => stats.wsEvents.push({ at: Date.now(), id: f.id, ev, ...x });
          ws.on('open', () => wl('open'));
          ws.on('message', (d) => wl('message', { n: d.length }));
          ws.on('open', () => link.send(encJson(T.WS_OPENED, f.id, { protocol: ws.protocol })));
          ws.on('message', (d, bin) => link.send(bin ? enc(T.WS_BIN, f.id, new Uint8Array(d)) : encText(T.WS_TEXT, f.id, d.toString())));
          ws.on('close', (code, reason) => { wl('close', { code }); link.send(encJson(T.WS_CLOSE, f.id, { code, reason: reason.toString() })); wss.delete(f.id); });
          ws.on('error', () => {});
          break;
        }
        case T.WS_TEXT: wss.get(f.id)?.send(text(f.payload)); break;
        case T.WS_BIN: wss.get(f.id)?.send(Buffer.from(f.payload)); break;
        case T.WS_CLOSE: { const ws = wss.get(f.id); if (ws) { const c = parseJson(f.payload); ws.close(c.code === 1005 ? 1000 : c.code); } break; }
        default: stats.rejected++;
      }
    });
  }

  const appServer = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'POST' && u.pathname === '/signal/offer') {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        const { sdp } = JSON.parse(b);
        const peer = new nodeDataChannel.PeerConnection('host', { iceServers: [] });
        peers.push(peer);
        const t0 = Date.now();
        peer.onStateChange((s) => stats.ice.push('state:' + s));
        peer.onIceStateChange((s) => stats.ice.push('ice:' + s));
        peer.onLocalCandidate((c) => stats.ice.push('local:' + c));
        peer.onDataChannel((ch) => {
          stats.labels.push(ch.getLabel());
          stats.channelAt[ch.getLabel()] = Date.now() - t0;
          if (ch.getLabel() === 'arc') ch.onMessage((m) => ch.sendMessage(`echo:${m}`));
          else if (ch.getLabel() === 'arc-preview') previewChannel(ch);
        });
        peer.onGatheringStateChange((s) => {
          if (s === 'complete') { const d = peer.localDescription(); res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(d)); }
        });
        peer.setRemoteDescription(sdp, 'offer');
      });
      return;
    }
    if (u.pathname === '/') return serveStatic(path.join(here, 'web'), '/app.html', res);
    serveStatic(path.join(here, 'web'), u.pathname, res);
  });

  const previewServer = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    stats.previewLog.push({ path: u.pathname, host: req.headers.host, cookie: req.headers.cookie ?? null, site: req.headers['sec-fetch-site'] ?? null, dest: req.headers['sec-fetch-dest'] ?? null });
    if (u.pathname === '/sw.js') { stats.previewSwFetches++; return serveStatic(path.join(here, 'web/preview'), '/sw.js', res, { 'service-worker-allowed': '/', 'cache-control': 'no-cache' }); }
    if (u.pathname.startsWith('/__arc/')) return serveStatic(path.join(here, 'web/preview'), u.pathname.slice(6), res, { 'cache-control': 'no-cache' });
    stats.previewLeaks++; // a request that reached the origin server means the SW was not in control
    res.writeHead(404).end('preview origin: service worker not in control');
  });

  const bundledServer = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const cache = u.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    const file = path.join(distDir, u.pathname);
    serveStatic(distDir, fs.existsSync(file) && fs.statSync(file).isFile() ? u.pathname : '/index.html', res, { 'cache-control': cache });
  });

  await Promise.all([[appServer, appPort], [previewServer, previewPort], [bundledServer, bundledPort]].map(([s, p]) => new Promise((r) => s.listen(p, r))));
  return {
    state, stats,
    async close() { peers.forEach((p) => { try { p.close(); } catch {} }); [appServer, previewServer, bundledServer].forEach((s) => { s.closeAllConnections(); s.close(); }); nodeDataChannel.cleanup(); },
  };
}
