/* global self, caches */

// The service worker of a preview origin. It answers every request of the preview page by sending it to the relay page
// of the same session, which hands it to the app page, which sends it to the host over the preview connection. It keeps
// only a bounded client-to-session map in memory; a request whose session is unknown is answered 503, never sent to a relay of another preview, so a restarted worker re-learns sessions from client URLs or shim pings.
const RESERVED_PREFIX = '/__arc/';
const RELAY_PATH = '/__arc/relay.html';
const SESSION_PARAM = '__arc_session';
const SAFE_SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const CACHE_NAME = 'arc-preview-v2';
const RELAY_ACK_MS = 1500;
const MAX_CLIENT_SESSIONS = 200;
// A file whose name holds a content hash never changes, so a cached copy needs no revalidation.
const HASHED_FILE = /[-.][A-Za-z0-9_-]{8,}\.(js|mjs|css|woff2?|ttf|png|jpe?g|gif|webp|svg|ico|map)$/;

const clientSessions = new Map();

function parseOrigin(value) {
  if (!value) {
    return null;
  }
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value ? url.origin : null;
  } catch {
    return null;
  }
}

function isSafeSessionId(value) {
  return typeof value === 'string' && SAFE_SESSION_ID.test(value);
}

function rememberClientSession(clientId, sessionId) {
  if (!clientId || !isSafeSessionId(sessionId)) {
    return;
  }
  clientSessions.delete(clientId);
  clientSessions.set(clientId, sessionId);
  if (clientSessions.size > MAX_CLIENT_SESSIONS) {
    clientSessions.delete(clientSessions.keys().next().value);
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  const message = event.data;
  if (message?.type === 'client.register' && event.source?.id && isSafeSessionId(message.session)) {
    rememberClientSession(event.source.id, message.session);
  }
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && !url.pathname.startsWith(RESERVED_PREFIX)) {
    event.respondWith(serve(event, url));
  }
});

// Files with a content hash are shared by every preview of the origin; any other entry is revalidated by ETag and is
// keyed by session, so one preview never reads the copy of another.
function cacheKeyFor(url, sessionId) {
  const scope = HASHED_FILE.test(url.pathname) ? 'shared' : sessionId;
  return new Request(`${self.location.origin}${RESERVED_PREFIX}cache/${scope}${url.pathname}${url.search}`);
}

function plain(status, text) {
  return new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

// `Blob.arrayBuffer()` throws NotFoundError inside a WebKit service worker, so a body is read from the request itself.
async function readBody(request) {
  if (request.method === 'GET' || request.method === 'HEAD') {
    return null;
  }
  try {
    return await request.arrayBuffer();
  } catch {
    return new Response(request.body).arrayBuffer();
  }
}

async function resolveSessionId(event, url) {
  const fromQuery = url.searchParams.get(SESSION_PARAM);
  if (isSafeSessionId(fromQuery)) {
    return fromQuery;
  }
  if (event.clientId) {
    const cached = clientSessions.get(event.clientId);
    if (cached) {
      return cached;
    }
    const client = typeof self.clients.get === 'function' ? await self.clients.get(event.clientId) : undefined;
    if (client?.url) {
      const fromClient = new URL(client.url).searchParams.get(SESSION_PARAM);
      if (isSafeSessionId(fromClient)) {
        return fromClient;
      }
    }
  }
  return null;
}

// Safari keeps the clients of earlier page loads in `matchAll()`, so the relay is the last visible one, never the first
// listed; a candidate that does not acknowledge the request in time is skipped for the one before it.
async function relayCandidates(sessionId) {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const relays = windows.filter((client) => {
    const parsed = new URL(client.url);
    if (parsed.pathname !== RELAY_PATH || !parseOrigin(parsed.searchParams.get('parent'))) {
      return false;
    }
    return parsed.searchParams.get('session') === sessionId;
  });
  const visible = relays.filter(client => client.visibilityState === 'visible');
  return [...visible.reverse(), ...relays.filter(client => client.visibilityState !== 'visible').reverse()];
}

function open(relay, message, transfer) {
  const parentOrigin = parseOrigin(new URL(relay.url).searchParams.get('parent'));
  if (!parentOrigin) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), RELAY_ACK_MS);
    const queue = [];
    let acknowledged = false;
    let deliver = null;
    channel.port1.onmessage = (event) => {
      if (!acknowledged && event.data.type === 'ack') {
        acknowledged = true;
        clearTimeout(timer);
        resolve({
          port: channel.port1,
          parentOrigin,
          next: () => queue.length > 0
            ? Promise.resolve(queue.shift())
            : new Promise((wake) => {
              deliver = wake;
            }),
        });
        return;
      }
      if (deliver) {
        const wake = deliver;
        deliver = null;
        wake(event.data);
      } else {
        queue.push(event.data);
      }
    };
    try {
      relay.postMessage(message, [channel.port2, ...transfer]);
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

async function exchange(sessionId, message, transfer) {
  for (const relay of await relayCandidates(sessionId)) {
    const call = await open(relay, message, transfer);
    if (call) {
      return call;
    }
  }
  return null;
}

function bodyStream(call, encoding) {
  const stream = new ReadableStream({
    async pull(controller) {
      const message = await call.next();
      if (message.type === 'response.chunk') {
        controller.enqueue(new Uint8Array(message.bytes));
      } else if (message.type === 'response.end') {
        controller.close();
      } else {
        controller.error(new Error(message.message || 'The preview connection failed'));
      }
    },
    cancel() {
      call.port.postMessage({ type: 'cancel' });
    },
  });
  return encoding === 'gzip' ? stream.pipeThrough(new DecompressionStream('gzip')) : stream;
}

function withShim(html, parentOrigin, sessionId) {
  const sessionAttribute = isSafeSessionId(sessionId) ? ` data-arc-session="${sessionId}"` : '';
  const tag = `<script src="/__arc/shim.js" data-arc-parent="${parentOrigin}"${sessionAttribute}></script>`;
  const head = /<head[^>]*>/i.exec(html);
  return head ? html.slice(0, head.index + head[0].length) + tag + html.slice(head.index + head[0].length) : tag + html;
}

function responseHeaders(pairs, navigation, parentOrigin) {
  const headers = new Headers();
  for (const [name, value] of pairs) {
    if (name.toLowerCase() !== 'set-cookie') {
      headers.append(name, value);
    }
  }
  if (navigation) {
    headers.set('content-security-policy', `frame-ancestors ${parentOrigin}`);
  }
  return headers;
}

async function serve(event, url) {
  const { request } = event;
  const sessionId = await resolveSessionId(event, url);
  if (sessionId) {
    rememberClientSession(event.resultingClientId, sessionId);
    rememberClientSession(event.clientId, sessionId);
  }
  if (!sessionId) {
    return plain(503, 'The preview connection is not ready.');
  }
  const forwarded = new URL(url.href);
  forwarded.searchParams.delete(SESSION_PARAM);
  const cache = await caches.open(CACHE_NAME);
  const cacheKey = cacheKeyFor(forwarded, sessionId);
  const cached = request.method === 'GET' ? await cache.match(cacheKey) : undefined;
  if (cached && HASHED_FILE.test(forwarded.pathname)) {
    return cached;
  }
  const headers = [...request.headers].filter(([name]) => name !== 'if-none-match' && name !== 'if-modified-since');
  const etag = cached?.headers.get('etag');
  if (etag) {
    headers.push(['if-none-match', etag]);
  }
  const body = await readBody(request);
  const call = await exchange(sessionId, { type: 'request', method: request.method, path: forwarded.pathname + forwarded.search, headers, body }, body ? [body] : []);
  if (!call) {
    return plain(503, 'The preview connection is not ready.');
  }
  const head = await call.next();
  if (head.type !== 'response.head') {
    return plain(head.status || 502, head.message || 'The preview connection failed.');
  }
  if (head.status === 304 && cached) {
    return cached;
  }
  const navigation = request.mode === 'navigate' || request.destination === 'iframe' || request.destination === 'document';
  const responseHead = { status: head.status, statusText: head.statusText, headers: responseHeaders(head.headers, navigation, call.parentOrigin) };
  const nullBody = head.status === 204 || head.status === 304 || request.method === 'HEAD';
  if (nullBody) {
    call.port.postMessage({ type: 'cancel' });
    return new Response(null, responseHead);
  }
  const stream = bodyStream(call, head.encoding);
  const html = (responseHead.headers.get('content-type') || '').toLowerCase().startsWith('text/html');
  const response = html ? new Response(withShim(await new Response(stream).text(), call.parentOrigin, sessionId), responseHead) : new Response(stream, responseHead);
  if (request.method === 'GET' && head.status === 200 && responseHead.headers.has('etag')) {
    event.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}
