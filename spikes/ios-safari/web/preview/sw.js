const params = new URL(self.location.href).searchParams;
const APP = params.get('app');
const CACHE_ON = params.get('cache') !== '0';
const CACHE = 'arc-preview-v1';
const SKIP_REQ_HEADERS = new Set(['host', 'connection', 'content-length', 'accept-encoding']);

const DEBUG = params.get('dbg') === '1';
const dbg = (m, x = {}) => DEBUG && fetch(`${self.location.protocol}//${self.location.hostname}:4702/r`, { method: 'POST', body: JSON.stringify({ stage: 'sw', m, ...x }) }).catch(() => {});
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin) return;
  if (u.pathname.startsWith('/__arc/') || u.pathname === '/sw.js') return;
  e.respondWith(handle(e).catch((err) => new Response('arc sw error: ' + err.name + ': ' + err.message + '\n' + err.stack, { status: 500 })));
});

async function pickClient(e) {
  if (e.clientId) { const c = await self.clients.get(e.clientId); if (c) return c; }
  const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  dbg('clients', { all: all.map((c) => ({ id: c.id, url: c.url, type: c.frameType, vis: c.visibilityState, focused: c.focused })) });
  const live = all.filter((c) => c.visibilityState === 'visible');
  return live.filter((c) => c.frameType === 'nested').pop() ?? live.pop() ?? all.pop();
}

async function handle(e) {
  const req = e.request;  const cache = CACHE_ON && req.method === 'GET' ? await caches.open(CACHE) : null;
  const cached = cache ? await cache.match(req.url) : null;
  if (cached && /immutable/.test(cached.headers.get('cache-control') ?? '')) return cached;

   const client = await pickClient(e);
  dbg('fetch', { url: e.request.url, nav: e.request.mode, clientId: e.clientId, resulting: e.resultingClientId, client: client && { id: client.id, url: client.url, type: client.frameType } });
  if (!client) return new Response('arc preview: no relay client', { status: 503 });

  const headers = {};
  for (const [k, v] of req.headers) if (!SKIP_REQ_HEADERS.has(k)) headers[k] = v;
  if (cached?.headers.get('etag')) headers['if-none-match'] = cached.headers.get('etag');
  const u = new URL(req.url);
  const body = req.method === 'GET' || req.method === 'HEAD' ? null : await req.arrayBuffer();

  const { port1, port2 } = new MessageChannel();
  let ctrl; let unacked = 0; let headMsg; let done = false; let collectMode = false;
  const collected = [];
  const head = new Promise((resolve, reject) => {
    port1.onmessage = (m) => {
      const d = m.data;
      if (d.t === 'head') { headMsg = d; resolve(d); }
      else if (d.t === 'chunk') { unacked += d.data.byteLength; if (ctrl) ctrl.enqueue(new Uint8Array(d.data)); else collected.push(new Uint8Array(d.data)); if (collectMode) { port1.postMessage({ t: 'ack', bytes: unacked }); unacked = 0; } }
      else if (d.t === 'end') { done = true; if (ctrl) ctrl.close(); else endCollect?.(); }
      else if (d.t === 'err') { const err = new Error(d.message ?? 'tunnel error'); if (!headMsg) reject(err); else if (ctrl) ctrl.error(err); else endCollect?.(); }
    };
  });
  let endCollect;
  client.postMessage({ type: 'arc-fetch', req: { method: req.method, path: u.pathname + u.search, headers }, body }, body ? [port2, body] : [port2]);

   let h;
  try { h = await head; } catch (err) { return new Response('arc preview tunnel error: ' + err.message, { status: 502 }); }
  const resHeaders = new Headers();
  for (const [k, v] of Object.entries(h.headers)) { for (const x of [].concat(v)) { try { resHeaders.append(k, x); } catch {} } }

  if (h.status === 304 && cached) return cached;
   const isHtml = (resHeaders.get('content-type') ?? '').includes('text/html') && (req.destination === 'document' || req.destination === 'iframe');
  if (isHtml) {
    collectMode = true; if (unacked) { port1.postMessage({ t: 'ack', bytes: unacked }); unacked = 0; }
    if (!done) await new Promise((r) => { endCollect = r; });
       const dec = new TextDecoder(); const html = collected.map((c, i) => dec.decode(c, { stream: i < collected.length - 1 })).join('');
       const tag = `<script src="/__arc/client.js?app=${encodeURIComponent(APP)}"></script>`;
    const out = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
    resHeaders.delete('etag');
    return new Response(out, { status: h.status, headers: resHeaders });
  }
  const stream = new ReadableStream({
    start(c) { ctrl = c; for (const x of collected) c.enqueue(x); if (done) c.close(); },
    pull() { if (unacked) { port1.postMessage({ t: 'ack', bytes: unacked }); unacked = 0; } },
    cancel() { port1.postMessage({ t: 'cancel' }); },
  }, new CountQueuingStrategy({ highWaterMark: 8 }));
  const res = new Response(stream, { status: h.status, headers: resHeaders });
  const cc = resHeaders.get('cache-control') ?? '';
  if (cache && h.status === 200 && (/immutable/.test(cc) || resHeaders.get('etag'))) {
    e.waitUntil(cache.put(req.url, res.clone()));
  }
  return res;
}
