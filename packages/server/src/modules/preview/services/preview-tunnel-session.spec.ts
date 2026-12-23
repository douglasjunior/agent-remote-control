import { PREVIEW_PAGE_SCRIPT_PATH } from '@agent-remote-control/protocol/preview';
import {
  encodePreviewAck,
  encodePreviewFrame,
  PREVIEW_CHUNK_BYTES,
  PREVIEW_PROBE_BYTES as PROBE_BYTES,
  PREVIEW_PROBE_PATH,
  PREVIEW_FRAME_TYPES as FRAME,
  PREVIEW_WINDOW_BYTES,
  type PreviewResponseFrame,
} from '@agent-remote-control/protocol/preview-frames';
import { gunzipSync } from 'node:zlib';

import { createPreviewKit } from '../testing/create-preview-kit.js';
import { bytesOf, StubPreviewConnection, StubPreviewUpstream } from '../testing/stub-preview-tunnel.js';
import { PREVIEW_PAGE_SCRIPT } from '../utils/preview-page-script.util.js';
import { RESTARTING_PAGE_HTML } from '../utils/preview-restarting-page.util.js';

import { MAX_CONCURRENT_REQUESTS, MAX_REQUEST_BODY_BYTES, MAX_SOCKETS, PreviewTunnelSession } from './preview-tunnel-session.js';


const DIST = '/workspaces/shop/dist';
const TAG = `<script src="${PREVIEW_PAGE_SCRIPT_PATH}"></script>`;
const NAVIGATION: [string, string][] = [['accept', 'text/html']];
const PREVIEW = {
  setup: [],
  services: [{ name: 'web', command: 'pnpm dev --port {port}', directory: null, web: true, dependsOn: [], cleanupCommand: null, prepareCommand: null, buildCommand: 'pnpm build', outputDir: null }],
};
const text = (value: string) => new TextEncoder().encode(value);
const file = (contentType: string, content: Uint8Array | string, etag = '"v1"') => ({ bytes: typeof content === 'string' ? text(content) : content, contentType, etag });

describe('PreviewTunnelSession', () => {
  let kit: ReturnType<typeof createPreviewKit>;
  let connection: StubPreviewConnection;
  let upstream: StubPreviewUpstream;

  beforeEach(() => {
    kit = createPreviewKit();
    connection = new StubPreviewConnection();
    upstream = new StubPreviewUpstream();
    new PreviewTunnelSession(connection, { targets: kit.targets, runs: kit.runs, bundles: kit.bundles, upstream });
  });

  async function runBundle(): Promise<void> {
    kit.bundles.entries.add(DIST);
    await kit.projectPreviews.save('shop', PREVIEW);
    await kit.start.execute({ project: 'shop', mode: 'bundled', action: 'open' });
    await rs.waitFor(() => expect(kit.processes.started).toHaveLength(1));
    kit.processes.started.at(-1)!.exit(0);
    await rs.waitFor(() => expect(kit.runs.bundleDirectory('/workspaces/shop', 'web')).toBe(DIST));
  }

  async function runDev(): Promise<void> {
    kit.network.listening.add(5200);
    await kit.projectPreviews.save('shop', PREVIEW);
    await kit.start.execute({ project: 'shop', action: 'open' });
    await rs.waitFor(() => expect(kit.runs.servicePort('/workspaces/shop', 'web')).toBe(5200));
  }

  async function open(mode: 'dev' | 'bundled'): Promise<void> {
    await (mode === 'dev' ? runDev() : runBundle());
    connection.receive(FRAME.target, 0, { project: 'shop', mode, service: 'web' });
    await rs.waitFor(() => expect(connection.types()).toContain(FRAME.ready));
  }

  function request(id: number, path: string, options: { method?: string; headers?: [string, string][]; body?: Uint8Array } = {}): void {
    connection.receive(FRAME.request, id, { method: options.method ?? 'GET', path, headers: options.headers ?? [] });
    if (options.body) {
      connection.receive(FRAME.requestBody, id, options.body);
    }
    connection.receive(FRAME.requestEnd, id);
  }

  const answered = (id: number) => rs.waitFor(() => expect(connection.types(id)).toEqual(expect.arrayContaining([FRAME.responseEnd])));

  describe('the target', () => {
    it('should answer ready for a running bundled preview', async () => {
      await open('bundled');

      expect(connection.types()).toEqual([FRAME.ready]);
      expect(connection.closed).toBe(false);
    });

    it('should answer ready for a running dev preview of a task folder', async () => {
      kit.network.listening.add(5200);
      await kit.projectPreviews.save('shop', PREVIEW);
      await kit.start.execute({ project: 'shop', task: { conversationId: 'web-1', taskId: 'T-1' }, action: 'open' });
      await rs.waitFor(() => expect(kit.runs.servicePort('/workspaces/.worktrees/web-1/T-1', 'web')).toBe(5200));

      connection.receive(FRAME.target, 0, { project: 'shop', task: { conversationId: 'web-1', taskId: 'T-1' }, mode: 'dev', service: 'web' });

      await rs.waitFor(() => expect(connection.types()).toEqual([FRAME.ready]));
    });

    it('should refuse a connection that goes through a relay, without looking at the target', async () => {
      connection.relayed = true;

      connection.receive(FRAME.target, 0, { project: 'shop', mode: 'bundled', service: 'web' });

      expect(connection.json(FRAME.error)).toEqual([{ message: expect.stringContaining('direct connection'), status: 403 }]);
      expect(connection.closed).toBe(true);
    });

    it('should stop serving once the connection turns out to be relayed', async () => {
      await open('bundled');
      kit.bundles.files.set(`${DIST}/`, file('text/html', '<p>hi</p>'));
      connection.relayed = true;

      request(1, '/');

      await rs.waitFor(() => expect(connection.closed).toBe(true));
      expect(connection.types(1)).toEqual([]);
    });

    it.each([
      ['an unknown project', { project: 'missing', mode: 'bundled', service: 'web' }, 'Unknown project'],
      ['a preview that is not running', { project: 'shop', mode: 'bundled', service: 'web' }, 'not running'],
      ['a task with no folder', { project: 'shop', task: { conversationId: 'web-1', taskId: 'T-2' }, mode: 'dev', service: 'web' }, 'no folder yet'],
    ])('should refuse %s and close', async (_name, target, message) => {
      connection.receive(FRAME.target, 0, target);

      await rs.waitFor(() => expect(connection.closed).toBe(true));
      expect(connection.json(FRAME.error)).toEqual([{ message: expect.stringContaining(message), status: expect.any(Number) }]);
    });

    it('should refuse a target that does not match the protocol', async () => {
      connection.receive(FRAME.target, 0, { project: '', mode: 'dev', service: 'web' });

      expect(connection.json(FRAME.error)).toEqual([{ message: 'Invalid preview target', status: 400 }]);
      expect(connection.closed).toBe(true);
    });

    it('should refuse a second target', async () => {
      await open('bundled');

      connection.receive(FRAME.target, 0, { project: 'shop', mode: 'bundled', service: 'web' });

      expect(connection.json(FRAME.error)).toEqual([{ message: 'Invalid preview target', status: 400 }]);
    });

    it('should refuse a request before the target is named, and a frame it does not take', async () => {
      request(1, '/');
      expect(connection.json(FRAME.error)).toEqual([{ message: 'Name the preview first', status: 400 }]);
    });

    it('should refuse a frame only the host sends', async () => {
      await open('bundled');

      connection.receive(FRAME.response, 1, {});

      expect(connection.json(FRAME.error).at(-1)).toEqual({ message: 'Unexpected frame', status: 400 });
      expect(connection.closed).toBe(true);
    });

    it('should drop bytes that are not a frame', async () => {
      await open('bundled');

      connection.receiveBytes(new Uint8Array([200, 1]));

      expect(connection.types()).toEqual([FRAME.ready]);
    });

    it('should tell the browser when resolving the target fails unexpectedly', async () => {
      rs.spyOn(kit.targets, 'resolve').mockRejectedValue(new Error('boom'));

      connection.receive(FRAME.target, 0, { project: 'shop', mode: 'dev', service: 'web' });

      await rs.waitFor(() => expect(connection.closed).toBe(true));
      expect(connection.json(FRAME.error)).toEqual([{ message: 'The preview failed', status: 500 }]);
    });
  });

  describe('a bundled preview', () => {
    beforeEach(open.bind(null, 'bundled'));

    it('should serve a file with its type and etag, uncompressed when small', async () => {
      kit.bundles.files.set(`${DIST}/assets/app.js`, file('text/javascript', 'console.log(1)'));

      request(1, '/assets/app.js');
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([
        {
          status: 200,
          statusText: 'OK',
          headers: [['content-type', 'text/javascript'], ['etag', '"v1"'], ['cache-control', 'no-cache']],
          encoding: 'identity',
        },
      ]);
      expect(connection.body(FRAME.responseBody, 1).toString()).toBe('console.log(1)');
      expect(connection.types(1)).toEqual([FRAME.response, FRAME.responseBody, FRAME.responseEnd]);
    });

    it('should gzip a text file that is large enough', async () => {
      const source = 'const answer = 42;\n'.repeat(500);
      kit.bundles.files.set(`${DIST}/`, file('text/html', source));

      request(1, '/');
      await answered(1);

      expect((connection.json(FRAME.response, 1)[0] as PreviewResponseFrame).encoding).toBe('gzip');
      expect(gunzipSync(connection.body(FRAME.responseBody, 1)).toString()).toBe(source);
    });

    it('should not gzip what is already compressed, whatever its size', async () => {
      kit.bundles.files.set(`${DIST}/logo.png`, file('image/png', new Uint8Array(5_000)));

      request(1, '/logo.png');
      await answered(1);

      expect((connection.json(FRAME.response, 1)[0] as PreviewResponseFrame).encoding).toBe('identity');
      expect(connection.body(FRAME.responseBody, 1)).toHaveLength(5_000);
    });

    it('should answer 304 with no body when the browser has the file', async () => {
      kit.bundles.files.set(`${DIST}/app.css`, file('text/css', 'a{}'));

      request(1, '/app.css', { headers: [['If-None-Match', '"v1"']] });
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ status: 304, encoding: 'identity' })]);
      expect(connection.types(1)).toEqual([FRAME.response, FRAME.responseEnd]);
    });

    it('should answer a HEAD with the head only, even for a large text file', async () => {
      kit.bundles.files.set(`${DIST}/big.js`, file('text/javascript', 'x'.repeat(5_000)));

      request(1, '/big.js', { method: 'HEAD' });
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ status: 200, encoding: 'identity' })]);
      expect(connection.types(1)).toEqual([FRAME.response, FRAME.responseEnd]);
    });

    it('should put the page script tag in a document and keep its etag', async () => {
      kit.bundles.files.set(`${DIST}/`, file('text/html; charset=utf-8', '<head></head>'));

      request(1, '/', { headers: NAVIGATION });
      await answered(1);
      request(2, '/', { headers: [...NAVIGATION, ['if-none-match', '"v1"']] });
      await answered(2);
      request(3, '/', { headers: [['accept', '*/*']] });
      await answered(3);

      expect(connection.body(FRAME.responseBody, 1).toString()).toBe(`<head>${TAG}</head>`);
      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ headers: expect.arrayContaining([['etag', '"v1"']]) })]);
      expect(connection.json(FRAME.response, 2)).toEqual([expect.objectContaining({ status: 304 })]);
      expect(connection.body(FRAME.responseBody, 3).toString()).toBe('<head></head>');
    });

    it('should serve the page script from the host', async () => {
      request(1, PREVIEW_PAGE_SCRIPT_PATH);
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ status: 200, headers: [['content-type', 'text/javascript; charset=utf-8'], ['cache-control', 'no-cache']] })]);
      expect(connection.body(FRAME.responseBody, 1).toString()).toBe(PREVIEW_PAGE_SCRIPT);
    });

    it('should answer 404 for a file the build did not write', async () => {
      request(1, '/missing.js');
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ status: 404 })]);
      expect(connection.body(FRAME.responseBody, 1).toString()).toBe('Not found');
    });

    it('should answer a route of the app with the entry page of the build', async () => {
      kit.bundles.files.set(`${DIST}/`, file('text/html; charset=utf-8', '<head></head>'));

      request(1, '/orders/7', { headers: NAVIGATION });
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ status: 200 })]);
      expect(connection.body(FRAME.responseBody, 1).toString()).toBe(`<head>${TAG}</head>`);
    });

    it('should answer 404 for a missing file that is not a page, though the build has an entry page', async () => {
      kit.bundles.files.set(`${DIST}/`, file('text/html; charset=utf-8', '<head></head>'));

      request(1, '/missing.js', { headers: [['accept', '*/*']] });
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ status: 404 })]);
    });

    it('should answer 404 for a page when the build has no entry page', async () => {
      request(1, '/orders/7', { headers: NAVIGATION });
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ status: 404 })]);
    });

    it('should serve files only', async () => {
      request(1, '/', { method: 'POST' });

      expect(connection.json(FRAME.error, 1)).toEqual([{ message: 'A bundled preview serves files only', status: 405 }]);
    });

    it('should refuse a path that could name another host or split a header', async () => {
      request(1, '//evil.example/x');
      request(2, 'http://evil.example/');
      request(3, '/a\r\nHost: evil');
      request(4, '/\\evil');

      await rs.waitFor(() => expect(connection.json(FRAME.error)).toHaveLength(4));
      expect(connection.json(FRAME.error)).toEqual(Array.from({ length: 4 }, () => ({ message: 'Invalid request path', status: 400 })));
      expect(kit.bundles.files.size).toBe(0);
    });

    it('should serve the probe from the host itself, in chunks the window lets through', async () => {
      request(1, PREVIEW_PROBE_PATH);
      await rs.waitFor(() => expect(connection.body(FRAME.responseBody, 1).length).toBeGreaterThanOrEqual(PREVIEW_WINDOW_BYTES));
      await Promise.resolve();

      expect(connection.body(FRAME.responseBody, 1).length).toBeLessThan(PROBE_BYTES);
      expect(connection.frames.filter(frame => frame.type === FRAME.responseBody).every(frame => frame.payload.length <= PREVIEW_CHUNK_BYTES)).toBe(true);

      await rs.waitFor(() => {
        connection.receiveBytes(encodePreviewAck(PREVIEW_WINDOW_BYTES));
        expect(connection.types(1)).toContain(FRAME.responseEnd);
      });

      expect(connection.body(FRAME.responseBody, 1)).toHaveLength(PROBE_BYTES);
    });

    it('should stop sending when the request is cancelled', async () => {
      request(1, PREVIEW_PROBE_PATH);
      await rs.waitFor(() => expect(connection.body(FRAME.responseBody, 1).length).toBeGreaterThanOrEqual(PREVIEW_WINDOW_BYTES));

      connection.receive(FRAME.cancel, 1);
      connection.receiveBytes(encodePreviewAck(PREVIEW_WINDOW_BYTES));
      await Promise.resolve();
      await Promise.resolve();

      expect(connection.types(1)).not.toContain(FRAME.responseEnd);
    });

    it('should tell the browser when the preview stopped running', async () => {
      await kit.runs.stop('/workspaces/shop', 'bundled', 'idle');

      request(1, '/');

      await rs.waitFor(() => expect(connection.json(FRAME.error, 1)).toEqual([{ message: 'The preview is not running', status: 503 }]));
    });

    it('should keep the preview from going idle while it is used', async () => {
      const touch = rs.spyOn(kit.runs, 'touch');
      kit.bundles.files.set(`${DIST}/`, file('text/html', '<p></p>'));

      request(1, '/');
      await answered(1);

      expect(touch).toHaveBeenCalledWith('/workspaces/shop', 'bundled');
    });

    it('should refuse a WebSocket', async () => {
      connection.receive(FRAME.socketOpen, 5, { path: '/', protocols: [] });

      expect(connection.json(FRAME.socketClose, 5)).toEqual([{ code: 1008, reason: 'refused' }]);
    });
  });

  describe('a dev preview', () => {
    beforeEach(open.bind(null, 'dev'));

    it('should forward the request to the dev server with its own host and an uncompressed answer', async () => {
      request(1, '/src/main.tsx?t=1', {
        method: 'POST',
        headers: [['Accept-Encoding', 'gzip'], ['Origin', 'https://evil.example'], ['Host', 'evil.example'], ['X-Custom', 'yes'], ['Content-Length', '999']],
        body: text('payload'),
      });
      await answered(1);

      expect(upstream.requests).toHaveLength(1);
      const sent = upstream.requests[0];
      expect(sent).toMatchObject({ port: 5200, method: 'POST', path: '/src/main.tsx?t=1' });
      expect(Buffer.from(sent.body).toString()).toBe('payload');
      expect(sent.headers).toEqual([['X-Custom', 'yes'], ['host', '127.0.0.1:5200'], ['accept-encoding', 'identity'], ['content-length', '7']]);
    });

    it('should gzip a text answer, drop the headers that no longer hold and keep a redirect on the preview origin', async () => {
      const source = 'export const a = 1;\n'.repeat(200);
      upstream.response = async () => ({
        status: 302,
        statusText: 'Found',
        headers: [['Content-Type', 'text/javascript'], ['Content-Length', '999'], ['Content-Encoding', 'br'], ['Location', 'http://127.0.0.1:5200/next'], ['Connection', 'close']],
        body: bytesOf(text(source.slice(0, 1000)), text(source.slice(1000))),
      });

      request(1, '/');
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([
        {
          status: 302,
          statusText: 'Found',
          headers: [['Content-Type', 'text/javascript'], ['Location', '/next']],
          encoding: 'gzip',
        },
      ]);
      expect(gunzipSync(connection.body(FRAME.responseBody, 1)).toString()).toBe(source);
    });

    it('should send other types, redirects to the dev server root and no-content answers as they are', async () => {
      upstream.response = async () => ({ status: 204, statusText: 'No Content', headers: [['content-type', 'text/plain'], ['location', 'http://127.0.0.1:5200']], body: bytesOf() });
      request(1, '/a');
      await answered(1);
      upstream.response = async () => ({ status: 200, statusText: 'OK', headers: [['content-type', 'image/png']], body: bytesOf(new Uint8Array([1, 2, 3])) });
      request(2, '/b.png');
      await answered(2);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ encoding: 'identity', headers: [['content-type', 'text/plain'], ['location', '/']] })]);
      expect([...connection.body(FRAME.responseBody, 2)]).toEqual([1, 2, 3]);
    });

    it('should put the page script tag in a document before compressing it', async () => {
      upstream.response = async () => ({ status: 200, statusText: 'OK', headers: [['content-type', 'text/html'], ['accept-ranges', 'bytes']], body: bytesOf(text('<he'), text('ad></head>')) });

      request(1, '/', { headers: NAVIGATION });
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ encoding: 'gzip', headers: [['content-type', 'text/html']] })]);
      expect(gunzipSync(connection.body(FRAME.responseBody, 1)).toString()).toBe(`<head>${TAG}</head>`);
    });

    it('should serve the page script without asking the dev server', async () => {
      request(1, PREVIEW_PAGE_SCRIPT_PATH);
      await answered(1);

      expect(connection.body(FRAME.responseBody, 1).toString()).toBe(PREVIEW_PAGE_SCRIPT);
      expect(upstream.requests).toHaveLength(0);
    });

    it('should fail a request whose body breaks on the way', async () => {
      upstream.response = async () => ({
        status: 200,
        statusText: 'OK',
        headers: [['content-type', 'text/html']],
        body: (async function* () {
          yield text('<head>');
          throw new Error('cut');
        })(),
      });

      request(1, '/', { headers: NAVIGATION });

      await rs.waitFor(() => expect(connection.json(FRAME.error, 1)).toEqual([{ message: 'cut', status: 502 }]));
    });

    it('should not compress the answer to a HEAD', async () => {
      upstream.response = async () => ({ status: 200, statusText: 'OK', headers: [['content-type', 'text/html']], body: bytesOf() });

      request(1, '/', { method: 'HEAD' });
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ encoding: 'identity' })]);
    });

    it('should split a large body in chunks of at most the chunk size', async () => {
      upstream.response = async () => ({ status: 200, statusText: 'OK', headers: [['content-type', 'application/octet-stream']], body: bytesOf(new Uint8Array(PREVIEW_CHUNK_BYTES * 2 + 5)) });

      request(1, '/blob');
      await answered(1);

      expect(connection.frames.filter(frame => frame.type === FRAME.responseBody).map(frame => frame.payload.length)).toEqual([PREVIEW_CHUNK_BYTES, PREVIEW_CHUNK_BYTES, 5]);
    });

    it('should answer 502 when the dev server cannot be reached', async () => {
      upstream.response = async () => {
        throw new Error('ECONNREFUSED');
      };

      request(1, '/');

      await rs.waitFor(() => expect(connection.json(FRAME.error, 1)).toEqual([{ message: 'ECONNREFUSED', status: 502 }]));
    });

    it.each([
      ['a navigation by Sec-Fetch-Dest', [['sec-fetch-dest', 'iframe']]],
      ['a navigation by Accept', [['accept', 'text/html,application/xhtml+xml']]],
    ] as const)('should answer %s with the restarting page when the dev server cannot be reached', async (_name, headers) => {
      upstream.response = async () => {
        throw new Error('ECONNREFUSED');
      };

      request(1, '/deep/link', { headers: headers.map(([name, value]) => [name, value] as [string, string]) });
      await answered(1);

      expect(connection.json(FRAME.response, 1)).toEqual([expect.objectContaining({ status: 503, encoding: 'identity', headers: expect.arrayContaining([['content-type', 'text/html; charset=utf-8']]) })]);
      const body = Buffer.concat(connection.frames.filter(frame => frame.type === FRAME.responseBody).map(frame => frame.payload)).toString('utf8');
      expect(body).toBe(RESTARTING_PAGE_HTML);
      expect(connection.json(FRAME.error, 1)).toEqual([]);
    });

    it('should answer an asset request 502 even when the dev server is down', async () => {
      upstream.response = async () => {
        throw new Error('ECONNREFUSED');
      };

      request(1, '/main.js', { headers: [['sec-fetch-dest', 'script'], ['accept', 'text/html']] });

      await rs.waitFor(() => expect(connection.json(FRAME.error, 1)).toEqual([{ message: 'ECONNREFUSED', status: 502 }]));
    });

    it('should describe a failure that is not an error', async () => {
      upstream.response = () => Promise.reject('down');

      request(1, '/');

      await rs.waitFor(() => expect(connection.json(FRAME.error, 1)).toEqual([{ message: 'down', status: 502 }]));
    });

    it('should abort the request to the dev server on a cancel, saying nothing', async () => {
      let aborted = false;
      upstream.response = request => new Promise((_resolve, reject) => {
        request.signal.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('aborted'));
        });
      });

      request(1, '/slow');
      await rs.waitFor(() => expect(upstream.requests).toHaveLength(1));
      connection.receive(FRAME.cancel, 1);

      await rs.waitFor(() => expect(aborted).toBe(true));
      expect(connection.types(1)).toEqual([]);
    });

    it('should acknowledge the body bytes it consumed', async () => {
      request(1, '/upload', { method: 'PUT', body: new Uint8Array(40_000) });
      await answered(1);

      expect(connection.frames.filter(frame => frame.type === FRAME.ack)).toHaveLength(1);
    });

    it('should refuse a request body that is too large', async () => {
      connection.receive(FRAME.request, 1, { method: 'POST', path: '/', headers: [] });
      for (let sent = 0; sent <= MAX_REQUEST_BODY_BYTES; sent += PREVIEW_CHUNK_BYTES) {
        connection.receive(FRAME.requestBody, 1, new Uint8Array(PREVIEW_CHUNK_BYTES));
      }
      connection.receive(FRAME.requestBody, 1, new Uint8Array(1));
      connection.receive(FRAME.requestEnd, 1);

      expect(connection.json(FRAME.error, 1)).toEqual([{ message: 'The request body is too large', status: 413 }]);
      expect(upstream.requests).toHaveLength(0);
    });

    it('should refuse more requests at once than it takes, and a repeated request id', async () => {
      for (let id = 1; id <= MAX_CONCURRENT_REQUESTS; id++) {
        connection.receive(FRAME.request, id, { method: 'GET', path: '/', headers: [] });
      }
      connection.receive(FRAME.request, MAX_CONCURRENT_REQUESTS + 1, { method: 'GET', path: '/', headers: [] });
      connection.receive(FRAME.request, 1, { method: 'GET', path: '/', headers: [] });
      connection.receive(FRAME.request, 70, { path: '/' });

      expect(connection.json(FRAME.error, MAX_CONCURRENT_REQUESTS + 1)).toEqual([{ message: 'Too many requests at once', status: 429 }]);
      expect(connection.json(FRAME.error, 1)).toEqual([{ message: 'Invalid request', status: 400 }]);
      expect(connection.json(FRAME.error, 70)).toEqual([{ message: 'Invalid request', status: 400 }]);
    });

    it('should ignore a body or an end for a request it does not know', async () => {
      connection.receive(FRAME.requestBody, 9, new Uint8Array(3));
      connection.receive(FRAME.requestEnd, 9);
      connection.receive(FRAME.cancel, 9);

      expect(connection.types()).toEqual([FRAME.ready]);
    });

    it('should abort what is in flight when the connection closes', async () => {
      let signal: AbortSignal | undefined;
      upstream.response = request => new Promise(() => {
        signal = request.signal;
      });
      request(1, '/slow');
      await rs.waitFor(() => expect(signal).toBeDefined());

      connection.emitClose();

      expect(signal!.aborted).toBe(true);
    });

    describe('WebSockets', () => {
      const openSocket = async (id = 1) => {
        connection.receive(FRAME.socketOpen, id, { path: '/?token=x', protocols: ['vite-hmr'] });
        const socket = upstream.sockets.at(-1)!;
        socket.emitOpen();
        return socket;
      };

      it('should open a socket to the dev server and say when it is open', async () => {
        const socket = await openSocket();

        expect(socket).toMatchObject({ port: 5200, path: '/?token=x', protocols: ['vite-hmr'] });
        expect(connection.types(1)).toEqual([FRAME.socketOpened]);
      });

      it('should carry text and binary messages both ways', async () => {
        const socket = await openSocket();

        socket.emitMessage(text('{"type":"connected"}'), false);
        socket.emitMessage(new Uint8Array([9]), true);
        await rs.waitFor(() => expect(connection.frames.filter(frame => frame.type === FRAME.socketMessage)).toHaveLength(2));
        connection.receive(FRAME.socketMessage, 1, new Uint8Array([0, ...text('ping')]));
        connection.receive(FRAME.socketMessage, 1, new Uint8Array([1, 7]));
        connection.receive(FRAME.socketMessage, 1, new Uint8Array([]));

        const messages = connection.frames.filter(frame => frame.type === FRAME.socketMessage).map(frame => [frame.payload[0], [...frame.payload.subarray(1)]]);
        expect(messages).toEqual([[0, [...text('{"type":"connected"}')]], [1, [9]]]);
        expect(socket.sent).toEqual([['ping', false], ['\u0007', true]]);
      });

      it('should close the browser side when the dev server closes, and the dev server side when the browser does', async () => {
        const first = await openSocket(1);
        const second = await openSocket(2);

        first.emitClose(1001, 'x'.repeat(200));
        connection.receive(FRAME.socketClose, 2, { code: 4000, reason: 'bye' });
        connection.receive(FRAME.socketClose, 2, text('not json'));

        expect(connection.json(FRAME.socketClose, 1)).toEqual([{ code: 1001, reason: 'x'.repeat(120) }]);
        expect(second.closedWith).toEqual([1000, '']);
        connection.receive(FRAME.cancel, 2);
        expect(second.closedWith).toEqual([1000, 'cancelled']);
      });

      it('should close a socket whose message is too large for the channel', async () => {
        const socket = await openSocket();

        socket.emitMessage(new Uint8Array(300 * 1024), true);

        expect(socket.closedWith).toEqual([1009, 'message too big']);
      });

      it('should refuse a socket with an invalid open, an unsafe path, a repeated id or too many', async () => {
        await openSocket(1);
        connection.receive(FRAME.socketOpen, 1, { path: '/', protocols: [] });
        connection.receive(FRAME.socketOpen, 2, { path: '//evil', protocols: [] });
        connection.receive(FRAME.socketOpen, 3, { nope: true });
        for (let id = 10; id < 10 + MAX_SOCKETS; id++) {
          connection.receive(FRAME.socketOpen, id, { path: '/', protocols: [] });
        }

        expect(connection.json(FRAME.socketClose, 1)).toEqual([{ code: 1008, reason: 'refused' }]);
        expect(connection.json(FRAME.socketClose, 2)).toEqual([{ code: 1008, reason: 'refused' }]);
        expect(connection.json(FRAME.socketClose, 3)).toEqual([{ code: 1008, reason: 'refused' }]);
        expect(connection.json(FRAME.socketClose, 10 + MAX_SOCKETS - 1)).toEqual([{ code: 1008, reason: 'refused' }]);
      });

      it('should close every socket and say nothing more when the connection closes', async () => {
        const socket = await openSocket();

        connection.emitClose();
        socket.emitClose(1006, '');
        socket.emitMessage(text('late'), false);
        await Promise.resolve();

        expect(socket.closedWith).toEqual([1001, 'preview closed']);
        expect(connection.types(1)).toEqual([FRAME.socketOpened]);
      });

      it('should drop a message that waited for room in the window after its socket closed', async () => {
        const socket = await openSocket();
        const big = new Uint8Array(PREVIEW_CHUNK_BYTES * 2);
        socket.emitMessage(big, true);
        socket.emitMessage(big, true);
        socket.emitMessage(big, true);
        socket.emitMessage(big, true);
        socket.emitMessage(big, true);
        socket.emitMessage(big, true);
        socket.emitMessage(big, true);
        socket.emitMessage(big, true);
        socket.emitMessage(big, true);
        await rs.waitFor(() => expect(connection.frames.filter(frame => frame.type === FRAME.socketMessage).length).toBeGreaterThan(0));
        const before = connection.frames.filter(frame => frame.type === FRAME.socketMessage).length;

        socket.emitClose(1000, '');
        connection.receiveBytes(encodePreviewAck(PREVIEW_WINDOW_BYTES * 4));
        await Promise.resolve();
        await Promise.resolve();

        expect(connection.frames.filter(frame => frame.type === FRAME.socketMessage)).toHaveLength(before);
      });
    });
  });

  it('should ignore frames after the connection closed', async () => {
    await open('bundled');
    connection.emitClose();
    connection.emitClose();

    request(1, '/');

    expect(connection.types()).toEqual([FRAME.ready]);
  });

  it('should send an empty target frame as invalid', async () => {
    connection.receiveBytes(encodePreviewFrame(FRAME.target, 0));

    expect(connection.json(FRAME.error)).toEqual([{ message: 'Invalid preview target', status: 400 }]);
  });
});
