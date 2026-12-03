/* global self, caches */

// The service worker of a preview origin. It answers every request of the preview page by sending it to the relay page
// of the same origin, which hands it to the app page, which sends it to the host over the preview connection. It keeps
// no state of its own: each request gets a fresh MessageChannel, so a worker the browser restarts loses nothing.
const APP_ORIGIN = '__ARC_APP_ORIGIN__';
const RESERVED_PREFIX = '/__arc/';
const RELAY_PATH = '/__arc/relay.html';
const CACHE_NAME = 'arc-preview-v1';
const SHIM_TAG = '<script src="/__arc/shim.js"></script>';
const RELAY_ACK_MS = 1500;
// A file whose name holds a content hash never changes, so a cached copy needs no revalidation.
const HASHED_FILE = /[-.][A-Za-z0-9_-]{8,}\.(js|mjs|css|woff2?|ttf|png|jpe?g|gif|webp|svg|ico|map)$/;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && !url.pathname.startsWith(RESERVED_PREFIX)) {
    event.respondWith(serve(event, url));
  }
});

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

// Safari keeps the clients of earlier page loads in `matchAll()`, so the relay is the last visible one, never the first
// listed; a candidate that does not acknowledge the request in time is skipped for the one before it.
async function relayCandidates() {
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const relays = windows.filter(client => new URL(client.url).pathname === RELAY_PATH);
  const visible = relays.filter(client => client.visibilityState === 'visible');
  return [...visible.reverse(), ...relays.filter(client => client.visibilityState !== 'visible').reverse()];
}

function open(relay, message, transfer) {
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

async function exchange(message, transfer) {
  for (const relay of await relayCandidates()) {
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

function withShim(html) {
  const head = /<head[^>]*>/i.exec(html);
  return head ? html.slice(0, head.index + head[0].length) + SHIM_TAG + html.slice(head.index + head[0].length) : SHIM_TAG + html;
}

function responseHeaders(pairs, navigation) {
  const headers = new Headers();
  for (const [name, value] of pairs) {
    if (name.toLowerCase() !== 'set-cookie') {
      headers.append(name, value);
    }
  }
  if (navigation) {
    headers.set('content-security-policy', `frame-ancestors ${APP_ORIGIN}`);
  }
  return headers;
}

async function serve(event, url) {
  const { request } = event;
  const cache = await caches.open(CACHE_NAME);
  const cached = request.method === 'GET' ? await cache.match(request) : undefined;
  if (cached && HASHED_FILE.test(url.pathname)) {
    return cached;
  }
  const headers = [...request.headers].filter(([name]) => name !== 'if-none-match' && name !== 'if-modified-since');
  const etag = cached?.headers.get('etag');
  if (etag) {
    headers.push(['if-none-match', etag]);
  }
  const body = await readBody(request);
  const call = await exchange({ type: 'request', method: request.method, path: url.pathname + url.search, headers, body }, body ? [body] : []);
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
  const responseHead = { status: head.status, statusText: head.statusText, headers: responseHeaders(head.headers, navigation) };
  const nullBody = head.status === 204 || head.status === 304 || request.method === 'HEAD';
  if (nullBody) {
    call.port.postMessage({ type: 'cancel' });
    return new Response(null, responseHead);
  }
  const stream = bodyStream(call, head.encoding);
  const html = (responseHead.headers.get('content-type') || '').toLowerCase().startsWith('text/html');
  const response = html ? new Response(withShim(await new Response(stream).text()), responseHead) : new Response(stream, responseHead);
  if (request.method === 'GET' && head.status === 200 && responseHead.headers.has('etag')) {
    event.waitUntil(cache.put(request, response.clone()));
  }
  return response;
}
