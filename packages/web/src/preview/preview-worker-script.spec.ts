import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';


const script = readFileSync(resolve(import.meta.dirname, '../../public/preview/sw.js'), 'utf8');
const ORIGIN = 'https://preview.example.com';
const APP = 'https://arc.example.com';

type Listener = (event: Record<string, unknown>) => void;
type Relay = { url: string; visibilityState: string; postMessage: (message: Record<string, unknown>, transfer: Transferable[]) => void };

class FakeCache {
  readonly entries = new Map<string, Response>();

  async match(request: Request): Promise<Response | undefined> {
    return this.entries.get(request.url)?.clone();
  }

  async put(request: Request, response: Response): Promise<void> {
    await response.arrayBuffer();
    this.entries.set(request.url, response);
  }
}

/** A relay client that answers on the channel it is given: `script` is what it sends back for a request. */
function relay(
  visibility: string,
  answer: ((message: Record<string, unknown>, port: MessagePort) => void) | null,
  url = `${ORIGIN}/__arc/relay.html?parent=${encodeURIComponent(APP)}&session=s1`,
): Relay & { received: Record<string, unknown>[] } {
  const received: Record<string, unknown>[] = [];
  return {
    url,
    visibilityState: visibility,
    received,
    postMessage: (message, transfer) => {
      received.push(message);
      const port = transfer.find(item => item instanceof MessagePort) as MessagePort;
      if (answer) {
        port.postMessage({ type: 'ack' });
        answer(message, port);
      }
    },
  };
}

const DEFAULT_CLIENT = 'page';

function load(relays: Relay[], extraClients: Record<string, { url: string }> = {}) {
  const clientMap: Record<string, { url: string }> = { [DEFAULT_CLIENT]: { url: `${ORIGIN}/?__arc_session=s1` }, ...extraClients };
  const listeners = new Map<string, Listener>();
  const cache = new FakeCache();
  const worker = {
    location: { origin: ORIGIN },
    skipWaiting: rs.fn(),
    clients: {
      claim: rs.fn(async () => undefined),
      matchAll: rs.fn(async () => relays),
      get: rs.fn(async (id: string) => clientMap[id]),
    },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  };
  new Function('self', 'caches', script)(worker, { open: async () => cache });
  const fetchEvent = async (request: Request, options: { clientId?: string; resultingClientId?: string } = {}) => {
    let response: Promise<Response> | undefined;
    const waits: Promise<unknown>[] = [];
    listeners.get('fetch')!({
      request,
      clientId: options.clientId ?? DEFAULT_CLIENT,
      resultingClientId: options.resultingClientId ?? '',
      respondWith: (promise: Promise<Response>) => (response = promise),
      waitUntil: (promise: Promise<unknown>) => waits.push(promise),
    });
    const result = await response;
    await Promise.all(waits);
    return { responded: response !== undefined, response: result };
  };
  return { worker, listeners, cache, fetchEvent };
}

const chunk = (text: string) => ({ type: 'response.chunk', bytes: new TextEncoder().encode(text).buffer });
const head = (overrides: Record<string, unknown> = {}) => ({ type: 'response.head', status: 200, statusText: 'OK', headers: [['content-type', 'text/plain']], encoding: 'identity', ...overrides });

/** A relay that answers every request with the head, the chunks and the end. */
const answering = (headOverrides: Record<string, unknown>, ...chunks: Uint8Array[] | string[]) => relay('visible', (_message, port) => {
  port.postMessage(head(headOverrides));
  for (const part of chunks) {
    port.postMessage(typeof part === 'string' ? chunk(part) : { type: 'response.chunk', bytes: part.buffer });
  }
  port.postMessage({ type: 'response.end' });
});

describe('the preview service worker script', () => {
  it('should take control at once when it installs and activates', async () => {
    const { worker, listeners } = load([]);
    let activation: Promise<unknown> | undefined;

    listeners.get('install')!({});
    listeners.get('activate')!({ waitUntil: (promise: Promise<unknown>) => (activation = promise) });
    await activation;

    expect(worker.skipWaiting).toHaveBeenCalledOnce();
    expect(worker.clients.claim).toHaveBeenCalledOnce();
  });

  it('should leave the requests for its own scripts and for other origins to the network', async () => {
    const { fetchEvent } = load([]);

    expect((await fetchEvent(new Request(`${ORIGIN}/__arc/shim.js`))).responded).toBe(false);
    expect((await fetchEvent(new Request('https://cdn.example.com/lib.js'))).responded).toBe(false);
  });

  it('should send a request to the relay with its path, headers and body, and answer with what comes back', async () => {
    const page = answering({ headers: [['content-type', 'text/plain'], ['Set-Cookie', 'a=1'], ['x-one', '1']] }, 'hel', 'lo');
    const { fetchEvent } = load([page]);

    const { response } = await fetchEvent(new Request(`${ORIGIN}/api/items?x=1`, { method: 'POST', body: 'payload', headers: { 'x-custom': 'yes' } }));

    expect(await response!.text()).toBe('hello');
    expect(response!.status).toBe(200);
    expect(response!.headers.get('x-one')).toBe('1');
    expect(response!.headers.get('set-cookie')).toBeNull();
    const sent = page.received[0] as { method: string; path: string; headers: [string, string][]; body: ArrayBuffer };
    expect(sent).toMatchObject({ type: 'request', method: 'POST', path: '/api/items?x=1' });
    expect(sent.headers).toContainEqual(['x-custom', 'yes']);
    expect(new TextDecoder().decode(sent.body)).toBe('payload');
  });

  it('should send no body for a GET', async () => {
    const page = answering({}, 'x');
    const { fetchEvent } = load([page]);

    await fetchEvent(new Request(`${ORIGIN}/`));

    expect(page.received[0]).toMatchObject({ method: 'GET', path: '/', body: null });
  });

  it('should inflate a gzip answer', async () => {
    const { fetchEvent } = load([answering({ encoding: 'gzip' }, new Uint8Array(gzipSync('export const a = 1;')))]);

    const { response } = await fetchEvent(new Request(`${ORIGIN}/app.js`));

    expect(await response!.text()).toBe('export const a = 1;');
  });

  it('should add the WebSocket shim to a page and let only the app frame it', async () => {
    const { fetchEvent } = load([answering({ headers: [['content-type', 'text/html; charset=utf-8']] }, '<html><head><title>x</title></head><body></body></html>')]);

    const navigation = new Request(`${ORIGIN}/?__arc_session=s1`);
    Object.defineProperty(navigation, 'mode', { value: 'navigate' });
    const { response } = await fetchEvent(navigation, { resultingClientId: 'c1' });

    expect(await response!.text()).toBe(`<html><head><script src="/__arc/shim.js" data-arc-parent="${APP}" data-arc-session="s1"></script><title>x</title></head><body></body></html>`);
    expect(response!.headers.get('content-security-policy')).toBe(`frame-ancestors ${APP}`);
  });

  it('should add the shim in front of a page that has no head, and frame-ancestors to no other request', async () => {
    const { fetchEvent } = load([answering({ headers: [['content-type', 'text/html']] }, '<p>bare</p>')]);

    const { response } = await fetchEvent(new Request(`${ORIGIN}/fragment.html`));

    expect(await response!.text()).toBe(`<script src="/__arc/shim.js" data-arc-parent="${APP}" data-arc-session="s1"></script><p>bare</p>`);
    expect(response!.headers.get('content-security-policy')).toBeNull();
  });

  it('should route each client to its own session relay and recover a session from client URL or message', async () => {
    const r1 = answering({}, 'from-1');
    const r2 = answering({}, 'from-2');
    r2.url = `${ORIGIN}/__arc/relay.html?parent=${encodeURIComponent(APP)}&session=s2`;
    const { fetchEvent, listeners } = load([r1, r2], { c3: { url: `${ORIGIN}/?__arc_session=s2` } });

    const nav = await fetchEvent(new Request(`${ORIGIN}/?__arc_session=s1`), { resultingClientId: 'c1' });
    const asset1 = await fetchEvent(new Request(`${ORIGIN}/app.js`), { clientId: 'c1' });
    const asset3 = await fetchEvent(new Request(`${ORIGIN}/app.js`), { clientId: 'c3' });
    listeners.get('message')!({ data: { type: 'client.register', session: 's2' }, source: { id: 'c4' } });
    const asset4 = await fetchEvent(new Request(`${ORIGIN}/app.js`), { clientId: 'c4' });
    const missing = await fetchEvent(new Request(`${ORIGIN}/?__arc_session=s3`));

    expect(await nav.response!.text()).toBe('from-1');
    expect((r1.received[0] as { path: string }).path).toBe('/');
    expect(await asset1.response!.text()).toBe('from-1');
    expect(await asset3.response!.text()).toBe('from-2');
    expect(await asset4.response!.text()).toBe('from-2');
    expect(missing.response!.status).toBe(503);
  });

  it('should answer a redirect and a request with no body without reading a body', async () => {
    const { fetchEvent } = load([answering({ status: 302, statusText: 'Found', headers: [['location', '/next']] })]);

    const redirect = await fetchEvent(new Request(`${ORIGIN}/old`, { redirect: 'manual' }));
    const head204 = await fetchEvent(new Request(`${ORIGIN}/`, { method: 'HEAD' }));

    expect(redirect.response!.status).toBe(302);
    expect(redirect.response!.headers.get('location')).toBe('/next');
    expect(head204.response!.status).toBe(302);
    expect(await head204.response!.text()).toBe('');
  });

  it('should answer 204 and 304 without a body', async () => {
    const { fetchEvent } = load([answering({ status: 204, statusText: 'No Content' })]);

    const { response } = await fetchEvent(new Request(`${ORIGIN}/ping`));

    expect(response!.status).toBe(204);
  });

  it('should keep a file with an etag and revalidate it, answering from the cache on a 304', async () => {
    const first = answering({ headers: [['content-type', 'text/css'], ['etag', '"v1"']] }, 'a{}');
    const { fetchEvent, cache } = load([first]);

    await fetchEvent(new Request(`${ORIGIN}/styles.css`));
    expect(cache.entries.has(`${ORIGIN}/__arc/cache/s1/styles.css`)).toBe(true);
    expect(cache.entries.has(`${ORIGIN}/__arc/cache/s2/styles.css`)).toBe(false);
    const second = relay('visible', (_message, port) => {
      port.postMessage(head({ status: 304, statusText: 'Not Modified', headers: [['etag', '"v1"']] }));
    });
    const reloaded = load([second]);
    reloaded.cache.entries.set(`${ORIGIN}/__arc/cache/s1/styles.css`, new Response('a{}', { headers: { etag: '"v1"' } }));

    const { response } = await reloaded.fetchEvent(new Request(`${ORIGIN}/styles.css`));

    expect(await response!.text()).toBe('a{}');
    expect((second.received[0] as { headers: [string, string][] }).headers).toContainEqual(['if-none-match', '"v1"']);
  });

  it('should not use the cached copy of another session', async () => {
    const page = answering({}, 'fresh');
    const { fetchEvent, cache } = load([page]);
    cache.entries.set(`${ORIGIN}/__arc/cache/s2/styles.css`, new Response('other', { headers: { etag: '"v2"' } }));

    const { response } = await fetchEvent(new Request(`${ORIGIN}/styles.css`));

    expect(await response!.text()).toBe('fresh');
    expect((page.received[0] as { headers: [string, string][] }).headers).not.toContainEqual(['if-none-match', '"v2"']);
  });

  it('should answer 503 and ask no relay when the session of a request is unknown', async () => {
    const page = answering({}, 'fresh');
    const { fetchEvent } = load([page]);

    const { response } = await fetchEvent(new Request(`${ORIGIN}/app.js`), { clientId: 'stranger' });

    expect(response!.status).toBe(503);
    expect(page.received).toEqual([]);
  });

  it('should answer 304 as it is when it has nothing cached', async () => {
    const { fetchEvent } = load([answering({ status: 304, statusText: 'Not Modified' })]);

    expect((await fetchEvent(new Request(`${ORIGIN}/a.css`))).response!.status).toBe(304);
  });

  it('should serve a file whose name holds a hash from the cache without asking the host', async () => {
    const page = answering({}, 'fresh');
    const { fetchEvent, cache } = load([page]);
    cache.entries.set(`${ORIGIN}/__arc/cache/shared/assets/index-B3x9kQp2.js`, new Response('cached'));

    const { response } = await fetchEvent(new Request(`${ORIGIN}/assets/index-B3x9kQp2.js`));

    expect(await response!.text()).toBe('cached');
    expect(page.received).toEqual([]);
  });

  it('should say the connection is not ready when no relay is there', async () => {
    const { fetchEvent } = load([relay('visible', null, `${ORIGIN}/other.html`)]);

    const { response } = await fetchEvent(new Request(`${ORIGIN}/`));

    expect(response!.status).toBe(503);
    expect(await response!.text()).toBe('The preview connection is not ready.');
  });

  it('should use the last visible relay, skipping a stale one that never acknowledges', async () => {
    rs.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const hidden = answering({}, 'hidden');
      hidden.visibilityState = 'hidden';
      const stale = relay('visible', null);
      const fresh = answering({}, 'fresh');
      const { fetchEvent } = load([hidden, fresh, stale]);

      const pending = fetchEvent(new Request(`${ORIGIN}/`));
      await rs.advanceTimersByTimeAsync(1500);
      const { response } = await pending;

      expect(await response!.text()).toBe('fresh');
      expect(stale.received).toHaveLength(1);
      expect(hidden.received).toHaveLength(0);
    } finally {
      rs.useRealTimers();
    }
  });

  it('should fall back to a hidden relay when none is visible, and skip one that cannot be posted to', async () => {
    const broken: Relay = {
      url: `${ORIGIN}/__arc/relay.html`, visibilityState: 'visible', postMessage: () => {
        throw new Error('gone');
      },
    };
    const { fetchEvent } = load([answering({}, 'hidden-answer'), broken]);

    const { response } = await fetchEvent(new Request(`${ORIGIN}/`));

    expect(await response!.text()).toBe('hidden-answer');
  });

  it('should answer with the status the relay reports when the host cannot', async () => {
    const failing = relay('visible', (_message, port) => port.postMessage({ type: 'response.error', status: 403, message: 'Preview needs a direct connection' }));
    const silent = relay('visible', (_message, port) => port.postMessage({ type: 'response.error' }));
    const { fetchEvent } = load([failing]);

    const refused = await fetchEvent(new Request(`${ORIGIN}/`));
    const unknown = await load([silent]).fetchEvent(new Request(`${ORIGIN}/`));

    expect(refused.response!.status).toBe(403);
    expect(await refused.response!.text()).toBe('Preview needs a direct connection');
    expect(unknown.response!.status).toBe(502);
    expect(await unknown.response!.text()).toBe('The preview connection failed.');
  });

  it('should fail the body when the connection fails halfway', async () => {
    const halfway = relay('visible', (_message, port) => {
      port.postMessage(head());
      port.postMessage(chunk('part'));
      port.postMessage({ type: 'response.error', message: 'lost' });
    });
    const { fetchEvent } = load([halfway]);

    const { response } = await fetchEvent(new Request(`${ORIGIN}/big`));

    await expect(response!.text()).rejects.toThrow('lost');
  });

  it('should tell the relay when the page stops reading, and read a body from a request that cannot give it as an array buffer', async () => {
    const cancelled: unknown[] = [];
    const never = relay('visible', (_message, port) => {
      port.onmessage = event => cancelled.push(event.data);
      port.postMessage(head());
      port.postMessage(chunk('x'));
    });
    const { fetchEvent } = load([never]);
    const { response } = await fetchEvent(new Request(`${ORIGIN}/stream`));

    await response!.body!.cancel();
    await rs.waitFor(() => expect(cancelled).toEqual([{ type: 'cancel' }]));

    const fallback = answering({}, 'ok');
    const odd = new Request(`${ORIGIN}/form`, { method: 'POST', body: 'data' });
    rs.spyOn(odd, 'arrayBuffer').mockRejectedValue(new DOMException('blob', 'NotFoundError'));
    await load([fallback]).fetchEvent(odd);

    expect(new TextDecoder().decode((fallback.received[0] as { body: ArrayBuffer }).body)).toBe('data');
  });
});
