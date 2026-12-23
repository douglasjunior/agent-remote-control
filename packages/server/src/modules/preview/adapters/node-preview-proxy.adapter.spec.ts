import { PREVIEW_PAGE_SCRIPT_PATH } from '@agent-remote-control/protocol/preview';
import { createServer, request as httpRequest, type IncomingHttpHeaders, type Server } from 'node:http';
import { createServer as createNetServer, Server as NetServer, type AddressInfo, type Socket as NetSocket } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';

import { PREVIEW_PAGE_SCRIPT } from '../utils/preview-page-script.util.js';
import { RESTARTING_PAGE_HTML } from '../utils/preview-restarting-page.util.js';

import { NodePreviewProxyAdapter } from './node-preview-proxy.adapter.js';


const TTL_MS = 120_000;
const LOOPBACK = '127.0.0.1';

describe('NodePreviewProxyAdapter', () => {
  const adapter = new NodePreviewProxyAdapter();
  const cleanups: (() => Promise<void>)[] = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      await cleanups.pop()!();
    }
  });

  async function startUpstream(): Promise<{
    port: number;
    requests: { method: string; url: string; headers: IncomingHttpHeaders; body: string }[];
    wsMessages: string[];
  }> {
    const requests: { method: string; url: string; headers: IncomingHttpHeaders; body: string }[] = [];
    const wsMessages: string[] = [];
    const server: Server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', chunk => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        requests.push({ method: req.method ?? 'GET', url: req.url ?? '/', headers: req.headers, body });
        if (req.url === '/reset') {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.write('partial', () => req.socket.resetAndDestroy());
          return;
        }
        if (req.url === '/abort') {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.write('partial', () => req.socket.destroy());
          return;
        }
        if (req.url === '/redirect') {
          res.writeHead(302, { Location: `http://127.0.0.1:${port}/target` });
          res.end();
          return;
        }
        if (req.url === '/external-redirect') {
          res.writeHead(302, { Location: 'https://example.com/out' });
          res.end();
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(`ok:${req.url}:${body}`);
      });
    });
    const wss = new WebSocketServer({ server });
    wss.on('connection', (ws) => {
      ws.on('message', (data) => {
        const text = String(data);
        wsMessages.push(text);
        ws.send(`echo:${text}`);
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    cleanups.push(() => new Promise<void>(resolve => wss.close(() => server.close(() => resolve()))));
    return { port, requests, wsMessages };
  }

  function httpGet(port: number, path: string, headers: Record<string, string> = {}, method = 'GET', body?: string) {
    return new Promise<{ status: number; headers: IncomingHttpHeaders; body: string }>((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port, path, method, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', reject);
      if (body !== undefined) {
        req.write(body);
      }
      req.end();
    });
  }

  it('should bind a preferred port when free and fall back to port 0 when occupied', async () => {
    const blocker = createNetServer();
    await new Promise<void>(resolve => blocker.listen(0, LOOPBACK, resolve));
    const busyPort = (blocker.address() as AddressInfo).port;
    cleanups.push(() => new Promise<void>(resolve => blocker.close(() => resolve())));

    const fallback = await adapter.start({ host: LOOPBACK, targetPort: 9999, preferredPort: busyPort, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => fallback.close());

    expect(fallback.port).toBeGreaterThan(0);
    expect(fallback.port).not.toBe(busyPort);

    const free = createNetServer();
    await new Promise<void>(resolve => free.listen(0, LOOPBACK, resolve));
    const freePort = (free.address() as AddressInfo).port;
    await new Promise<void>(resolve => free.close(() => resolve()));

    const preferred = await adapter.start({ host: LOOPBACK, targetPort: 9999, preferredPort: freePort, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => preferred.close());

    expect(preferred.port).toBe(freePort);
  });

  it('should listen on the host it is given and on no other interface', async () => {
    const listen = rs.spyOn(NetServer.prototype, 'listen');
    try {
      const proxy = await adapter.start({ host: LOOPBACK, targetPort: 9999, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
      cleanups.push(() => proxy.close());

      expect(listen).toHaveBeenCalledWith(0, LOOPBACK);
    } finally {
      listen.mockRestore();
    }
  });

  describe('page script', () => {
    const TAG = `<script src="${PREVIEW_PAGE_SCRIPT_PATH}"></script>`;
    const DOCUMENT = '<!doctype html><html><head></head><body>olá</body></html>';
    const NAVIGATION = { 'Sec-Fetch-Dest': 'iframe', 'Accept-Encoding': 'gzip, br' };

    async function startPages() {
      const encodings: (string | undefined)[] = [];
      const server = createServer((req, res) => {
        encodings.push(req.headers['accept-encoding']);
        if (req.headers['if-none-match'] === '"v1"' || req.headers['if-modified-since'] !== undefined) {
          res.writeHead(304).end();
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': Buffer.byteLength(DOCUMENT),
          'Accept-Ranges': 'bytes',
          ETag: '"v1"',
          ...(req.url === '/compressed' ? { 'Content-Encoding': 'br' } : {}),
        });
        res.end(DOCUMENT);
      });
      await new Promise<void>(resolve => server.listen(0, LOOPBACK, resolve));
      cleanups.push(() => new Promise<void>(resolve => server.close(() => resolve())));
      const proxy = await adapter.start({ host: LOOPBACK, targetPort: (server.address() as AddressInfo).port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
      cleanups.push(() => proxy.close());
      const exchange = await httpGet(proxy.port, `/?__arc_ticket=${proxy.issueTicket(LOOPBACK)}`);
      const cookie = exchange.headers['set-cookie']![0]!.split(';')[0]!;
      return { proxy, cookie, encodings };
    }

    it('should put the script tag in a document and ask the dev server for it uncompressed', async () => {
      const { proxy, cookie, encodings } = await startPages();

      const page = await httpGet(proxy.port, '/', { Cookie: cookie, ...NAVIGATION });

      expect(page.body).toBe(DOCUMENT.replace('<head>', `<head>${TAG}`));
      expect(page.headers['content-length']).toBeUndefined();
      expect(page.headers['accept-ranges']).toBeUndefined();
      expect(page.headers.etag).toBe('"v1"');
      expect(encodings).toEqual(['identity']);
    });

    it('should fetch a document whole when the browser holds a copy, and let other files revalidate', async () => {
      const { proxy, cookie } = await startPages();
      const validators = { 'If-None-Match': '"v1"', 'If-Modified-Since': 'Wed, 23 Dec 2026 10:00:00 GMT' };

      const page = await httpGet(proxy.port, '/', { Cookie: cookie, ...NAVIGATION, ...validators });
      const file = await httpGet(proxy.port, '/app.js', { Cookie: cookie, 'Sec-Fetch-Dest': 'script', ...validators });

      expect(page.status).toBe(200);
      expect(page.body).toContain(TAG);
      expect(file.status).toBe(304);
    });

    it.each([
      ['a fetched fragment', '/', { 'Sec-Fetch-Dest': 'empty', 'Accept-Encoding': 'gzip, br' }, 'GET', 'gzip, br'],
      ['a HEAD', '/', NAVIGATION, 'HEAD', 'gzip, br'],
      ['a document that comes compressed anyway', '/compressed', NAVIGATION, 'GET', 'identity'],
    ])('should leave %s as it is', async (_name, path, headers, method, encoding) => {
      const { proxy, cookie, encodings } = await startPages();

      const answer = await httpGet(proxy.port, path, { Cookie: cookie, ...headers }, method);

      expect(answer.body).toBe(method === 'HEAD' ? '' : DOCUMENT);
      expect(answer.headers['content-length']).toBe(String(Buffer.byteLength(DOCUMENT)));
      expect(encodings).toEqual([encoding]);
    });

    it('should serve the script itself, to an authenticated browser only', async () => {
      const { proxy, cookie, encodings } = await startPages();

      const script = await httpGet(proxy.port, PREVIEW_PAGE_SCRIPT_PATH, { Cookie: cookie });
      const anonymous = await httpGet(proxy.port, PREVIEW_PAGE_SCRIPT_PATH);

      expect(script).toMatchObject({ status: 200, body: PREVIEW_PAGE_SCRIPT });
      expect(script.headers['content-type']).toBe('text/javascript; charset=utf-8');
      expect(script.headers['cache-control']).toBe('no-cache');
      expect(script.headers['set-cookie']?.[0]).toContain('__arc_preview_');
      expect(anonymous.status).toBe(401);
      expect(encodings).toEqual([]);
    });
  });

  it.each([
    ['/a?flag&q=%20x+y&__arc_ticket=T', '/a?flag&q=%20x+y'],
    ['/a?__arc_ticket=T&b=1', '/a?b=1'],
    ['//evil.example/x?__arc_ticket=T', '/evil.example/x'],
    ['/\\evil.example?__arc_ticket=T', '/evil.example'],
    ['/.//evil.example?__arc_ticket=T', '/.//evil.example'],
    ['/%2E%2e//evil.example?__arc_ticket=T', '/%2E%2e//evil.example'],
    ['///\\/evil.example?__arc_ticket=T', '/evil.example'],
    ['//[?__arc_ticket=T', '/['],
    ['/.well-known/x?__arc_ticket=T', '/.well-known/x'],
  ])('should redirect the ticket of %s to %s on the same origin', async (path, location) => {
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: 9999, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());

    const exchange = await httpGet(proxy.port, path.replace('=T', `=${proxy.issueTicket(LOOPBACK)}`));

    expect(exchange.status).toBe(302);
    expect(exchange.headers.location).toBe(location);
    expect(new URL(location, `http://${LOOPBACK}:${proxy.port}`).host).toBe(`${LOOPBACK}:${proxy.port}`);
  });

  it('should exchange a single-use ticket for an HttpOnly cookie, proxy HTTP requests and reject unauthenticated ones', async () => {
    const upstream = await startUpstream();
    const onActivity = rs.fn();
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: upstream.port, sessionTtlMs: TTL_MS, onActivity });
    cleanups.push(() => proxy.close());

    const unauthorized = await httpGet(proxy.port, '/');
    expect(unauthorized.status).toBe(401);

    const ticket = proxy.issueTicket(LOOPBACK);
    const exchange = await httpGet(proxy.port, `/app?foo=bar&__arc_ticket=${encodeURIComponent(ticket)}`, { 'Sec-Fetch-Site': 'cross-site' });
    expect(exchange.status).toBe(302);
    expect(exchange.headers.location).toBe('/app?foo=bar');
    expect(exchange.headers['cache-control']).toBe('no-store');
    const setCookie = exchange.headers['set-cookie']?.[0] ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=None; Secure; Partitioned');
    expect(setCookie).toContain('Max-Age=120');
    const cookiePair = setCookie.split(';')[0]!;

    const reused = await httpGet(proxy.port, `/app?__arc_ticket=${encodeURIComponent(ticket)}`);
    expect(reused.status).toBe(401);

    const invalidTicket = await httpGet(proxy.port, '/?__arc_ticket=invalid');
    expect(invalidTicket.status).toBe(401);

    const proxied = await httpGet(proxy.port, '/hello?x=1', { Cookie: `${cookiePair}; other=val` }, 'POST', 'ping');
    expect(proxied.status).toBe(200);
    expect(proxied.body).toBe('ok:/hello?x=1:ping');
    expect(proxied.headers['set-cookie']?.[0]).toContain('Max-Age=120');
    expect(proxied.headers['set-cookie']?.[0]).toContain('SameSite=None; Secure; Partitioned');
    expect(upstream.requests[0]!.headers.host).toBe(`127.0.0.1:${upstream.port}`);
    expect(upstream.requests[0]!.headers.cookie).toBe('other=val');

    const onlySessionCookie = await httpGet(proxy.port, '/only', { Cookie: cookiePair });
    expect(onlySessionCookie.status).toBe(200);
    expect(upstream.requests[1]!.headers.cookie).toBeUndefined();

    const badCookie = await httpGet(proxy.port, '/', { Cookie: 'bad; __arc_preview_x=wrong' });
    expect(badCookie.status).toBe(401);

    const redirect = await httpGet(proxy.port, '/redirect', { Cookie: cookiePair });
    expect(redirect.status).toBe(302);
    expect(redirect.headers.location).toBe('/target');

    const externalRedirect = await httpGet(proxy.port, '/external-redirect', { Cookie: cookiePair });
    expect(externalRedirect.status).toBe(302);
    expect(externalRedirect.headers.location).toBe('https://example.com/out');

    expect(onActivity).toHaveBeenCalled();
  });

  it.each([['same-site'], ['same-origin'], ['none'], [undefined]])('should set a Lax cookie for a request with Sec-Fetch-Site %s, and keep it on proxied responses', async (fetchSite) => {
    const upstream = await startUpstream();
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: upstream.port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());

    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}`, fetchSite === undefined ? {} : { 'Sec-Fetch-Site': fetchSite });
    const setCookie = exchange.headers['set-cookie']![0]!;
    const proxied = await httpGet(proxy.port, '/hello', { Cookie: setCookie.split(';')[0]! });

    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).not.toMatch(/Secure|Partitioned/);
    expect(proxied.headers['set-cookie']?.[0]).toContain('SameSite=Lax');
  });

  it('should expire tickets after their TTL and cap pending tickets', async () => {
    rs.useFakeTimers({ toFake: ['Date'] });
    try {
      const proxy = await adapter.start({ host: LOOPBACK, targetPort: 9999, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
      cleanups.push(() => proxy.close());

      const first = proxy.issueTicket(LOOPBACK);
      for (let i = 0; i < 64; i += 1) {
        proxy.issueTicket(LOOPBACK);
      }
      const evicted = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(first)}`);
      expect(evicted.status).toBe(401);

      const fresh = proxy.issueTicket(LOOPBACK);
      rs.advanceTimersByTime(61_000);
      const expired = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(fresh)}`);
      expect(expired.status).toBe(401);

      expect(proxy.issueTicket(LOOPBACK)).not.toBe(fresh);
    } finally {
      rs.useRealTimers();
    }
  });

  it('should answer 502 when the upstream server is unreachable', async () => {
    const dead = createNetServer();
    await new Promise<void>(resolve => dead.listen(0, '127.0.0.1', resolve));
    const deadPort = (dead.address() as AddressInfo).port;
    await new Promise<void>(resolve => dead.close(() => resolve()));

    const proxy = await adapter.start({ host: LOOPBACK, targetPort: deadPort, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());

    const ticket = proxy.issueTicket(LOOPBACK);
    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(ticket)}`);
    const cookiePair = exchange.headers['set-cookie']![0]!.split(';')[0]!;

    const res = await httpGet(proxy.port, '/', { Cookie: cookiePair });
    expect(res.status).toBe(502);
    expect(res.body).toBe('Bad Gateway');

    const asset = await httpGet(proxy.port, '/main.js', { Cookie: cookiePair, 'Sec-Fetch-Dest': 'script', Accept: '*/*' });
    expect(asset.status).toBe(502);
  });

  it.each([
    ['a top-level navigation', { 'Sec-Fetch-Dest': 'document', Accept: 'text/html' }],
    ['an iframe navigation', { 'Sec-Fetch-Dest': 'iframe' }],
    ['a request that names only html in Accept', { Accept: 'text/html,application/xhtml+xml' }],
  ])('should answer %s with the restarting page when the upstream is unreachable', async (_name, extra) => {
    const dead = createNetServer();
    await new Promise<void>(resolve => dead.listen(0, '127.0.0.1', resolve));
    const deadPort = (dead.address() as AddressInfo).port;
    await new Promise<void>(resolve => dead.close(() => resolve()));

    const proxy = await adapter.start({ host: LOOPBACK, targetPort: deadPort, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());
    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}`);
    const cookiePair = exchange.headers['set-cookie']![0]!.split(';')[0]!;

    const res = await httpGet(proxy.port, '/deep/link?x=1', { Cookie: cookiePair, ...extra });

    expect(res.status).toBe(503);
    expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toBe(RESTARTING_PAGE_HTML);
  });

  it('should cut the response when the upstream dies after it started answering', async () => {
    const upstream = await startUpstream();
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: upstream.port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());
    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}`);
    const setCookie = exchange.headers['set-cookie']![0]!;
    expect(setCookie).toContain(`__arc_preview_${proxy.port}=`);

    const aborted = await new Promise<boolean>((resolve) => {
      const req = httpRequest({ host: '127.0.0.1', port: proxy.port, path: '/abort', headers: { Cookie: setCookie.split(';')[0]! } }, (res) => {
        res.resume();
        res.on('error', () => undefined);
        res.on('close', () => resolve(!res.complete));
      });
      req.on('error', () => resolve(true));
      req.end();
    });
    expect(aborted).toBe(true);
  });

  it('should cut the answer and keep serving when the upstream resets after it started answering', async () => {
    const upstream = await startUpstream();
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: upstream.port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());
    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}`);
    const cookiePair = exchange.headers['set-cookie']![0]!.split(';')[0]!;

    const cut = await new Promise<{ status: number; complete: boolean }>((resolve) => {
      const req = httpRequest({ host: '127.0.0.1', port: proxy.port, path: '/reset', headers: { Cookie: cookiePair, 'Sec-Fetch-Dest': 'document' } }, (res) => {
        res.resume();
        res.on('error', () => undefined);
        res.on('close', () => resolve({ status: res.statusCode ?? 0, complete: res.complete }));
      });
      req.on('error', () => resolve({ status: 0, complete: false }));
      req.end();
    });

    expect(cut).toEqual({ status: 200, complete: false });
    await expect(httpGet(proxy.port, '/after', { Cookie: cookiePair })).resolves.toMatchObject({ status: 200, body: 'ok:/after:' });
  });

  it('should drop the upstream request of a client that left before the answer and keep serving', async () => {
    const pending: { answer?: () => void; aborted: boolean } = { aborted: false };
    const slow = createServer((req, res) => {
      if (req.url !== '/slow') {
        res.end('ok');
        return;
      }
      res.on('close', () => {
        pending.aborted = !res.writableFinished;
      });
      pending.answer = () => res.end('late');
    });
    await new Promise<void>(resolve => slow.listen(0, '127.0.0.1', resolve));
    cleanups.push(() => new Promise<void>(resolve => slow.close(() => resolve())));
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: (slow.address() as AddressInfo).port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());
    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}`);
    const cookiePair = exchange.headers['set-cookie']![0]!.split(';')[0]!;

    const left = httpRequest({ host: '127.0.0.1', port: proxy.port, path: '/slow', headers: { Cookie: cookiePair } });
    left.on('error', () => undefined);
    left.end();
    await rs.waitFor(() => expect(pending.answer).toBeDefined());
    left.destroy();

    await rs.waitFor(() => expect(pending.aborted).toBe(true));
    pending.answer!();
    const next = await httpGet(proxy.port, '/after', { Cookie: cookiePair });
    expect(next).toMatchObject({ status: 200, body: 'ok' });
  });

  it('should drop an upgrade whose upstream is unreachable', async () => {
    const dead = createNetServer();
    await new Promise<void>(resolve => dead.listen(0, '127.0.0.1', resolve));
    const deadPort = (dead.address() as AddressInfo).port;
    await new Promise<void>(resolve => dead.close(() => resolve()));
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: deadPort, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());
    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}`);

    const ws = new WebSocket(`ws://127.0.0.1:${proxy.port}/hmr`, { headers: { Cookie: exchange.headers['set-cookie']![0]!.split(';')[0]! } });
    const failed = await new Promise<boolean>((resolve) => {
      ws.once('error', () => resolve(true));
      ws.once('open', () => resolve(false));
    });

    expect(failed).toBe(true);
  });

  it('should close the upstream socket of a client that leaves an upgrade and keep serving', async () => {
    const upstreamSockets: { socket: NetSocket; closed: boolean }[] = [];
    const raw = createNetServer((socket) => {
      const entry = { socket, closed: false };
      upstreamSockets.push(entry);
      socket.on('close', () => {
        entry.closed = true;
      });
      socket.resume();
    });
    await new Promise<void>(resolve => raw.listen(0, '127.0.0.1', resolve));
    cleanups.push(() => new Promise<void>((resolve) => {
      upstreamSockets.forEach(({ socket }) => socket.destroy());
      raw.close(() => resolve());
    }));
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: (raw.address() as AddressInfo).port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());
    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}`);
    const cookiePair = exchange.headers['set-cookie']![0]!.split(';')[0]!;

    const left = new WebSocket(`ws://127.0.0.1:${proxy.port}/hmr`, { headers: { Cookie: cookiePair } });
    left.on('error', () => undefined);
    await rs.waitFor(() => expect(upstreamSockets).toHaveLength(1));
    left.terminate();

    await rs.waitFor(() => expect(upstreamSockets[0]!.closed).toBe(true));
    const again = new WebSocket(`ws://127.0.0.1:${proxy.port}/hmr`, { headers: { Cookie: cookiePair } });
    again.on('error', () => undefined);
    cleanups.push(async () => again.terminate());
    await rs.waitFor(() => expect(upstreamSockets).toHaveLength(2));
  });

  it('should proxy authenticated WebSocket upgrades and reject unauthenticated upgrades', async () => {
    const upstream = await startUpstream();
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: upstream.port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());

    const rejected = new WebSocket(`ws://127.0.0.1:${proxy.port}/ws`);
    await new Promise<void>((resolve) => {
      rejected.once('unexpected-response', (_req, res) => {
        expect(res.statusCode).toBe(401);
        resolve();
      });
    });

    const ticket = proxy.issueTicket(LOOPBACK);
    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(ticket)}`);
    const cookiePair = exchange.headers['set-cookie']![0]!.split(';')[0]!;

    const ws = new WebSocket(`ws://127.0.0.1:${proxy.port}/hmr`, {
      headers: { Cookie: `${cookiePair}; extra=1`, Origin: `http://192.168.1.10:${proxy.port}` },
    });
    cleanups.push(async () => ws.terminate());

    const reply = await new Promise<string>((resolve, reject) => {
      ws.once('open', () => ws.send('reload'));
      ws.once('message', data => resolve(String(data)));
      ws.once('error', reject);
    });

    expect(reply).toBe('echo:reload');
    expect(upstream.wsMessages).toEqual(['reload']);
  });

  it('should serve only requests addressed to the hostname of the ticket', async () => {
    const upstream = await startUpstream();
    const proxy = await adapter.start({ host: LOOPBACK, targetPort: upstream.port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
    cleanups.push(() => proxy.close());

    const foreign = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket('Arc.Local'))}`, { Host: `evil.example:${proxy.port}` });
    expect(foreign.status).toBe(401);

    const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket('Arc.Local'))}`, { Host: `arc.local:${proxy.port}` });
    expect(exchange.status).toBe(302);
    expect(exchange.headers['set-cookie']![0]).toContain('SameSite=Lax');
    expect(exchange.headers['set-cookie']![0]).not.toContain('Secure');
    const cookiePair = exchange.headers['set-cookie']![0]!.split(';')[0]!;

    const rebound = await httpGet(proxy.port, '/', { Cookie: cookiePair, Host: `evil.example:${proxy.port}` });
    expect(rebound.status).toBe(401);
    const noHost = await httpGet(proxy.port, '/', { Cookie: cookiePair, Host: '' });
    expect(noHost.status).toBe(401);
    const addressed = await httpGet(proxy.port, '/', { Cookie: cookiePair, Host: `ARC.local:${proxy.port}` });
    expect(addressed.status).toBe(200);

    const ws = new WebSocket(`ws://127.0.0.1:${proxy.port}/hmr`, { headers: { Cookie: cookiePair } });
    const status = await new Promise<number>((resolve) => {
      ws.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
    });
    expect(status).toBe(401);
  });

  it('should let a session lapse after its lifetime without requests and keep at most 32 sessions', async () => {
    rs.useFakeTimers({ toFake: ['Date'] });
    try {
      const upstream = await startUpstream();
      const proxy = await adapter.start({ host: LOOPBACK, targetPort: upstream.port, sessionTtlMs: TTL_MS, onActivity: rs.fn() });
      cleanups.push(() => proxy.close());
      const open = async () => {
        const exchange = await httpGet(proxy.port, `/?__arc_ticket=${encodeURIComponent(proxy.issueTicket(LOOPBACK))}`);
        return exchange.headers['set-cookie']![0]!.split(';')[0]!;
      };

      const first = await open();
      rs.advanceTimersByTime(TTL_MS - 1000);
      expect((await httpGet(proxy.port, '/', { Cookie: first })).status).toBe(200);
      rs.advanceTimersByTime(TTL_MS - 1000);
      expect((await httpGet(proxy.port, '/', { Cookie: first })).status).toBe(200);
      rs.advanceTimersByTime(TTL_MS + 1000);
      expect((await httpGet(proxy.port, '/', { Cookie: first })).status).toBe(401);

      const oldest = await open();
      for (let i = 0; i < 32; i += 1) {
        await open();
      }
      expect((await httpGet(proxy.port, '/', { Cookie: oldest })).status).toBe(401);
    } finally {
      rs.useRealTimers();
    }
  });
});
