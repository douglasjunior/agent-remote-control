import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocketServer } from 'ws';

import { NodePreviewUpstreamAdapter } from './node-preview-upstream.adapter.js';


async function read(body: AsyncIterable<Uint8Array>): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of body) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}

describe('NodePreviewUpstreamAdapter', () => {
  const adapter = new NodePreviewUpstreamAdapter();
  let server: Server;
  let sockets: WebSocketServer;
  let port: number;
  let received: { method?: string; url?: string; host?: string; body: string; origin?: string; protocol?: string };

  beforeEach(async () => {
    received = { body: '' };
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => {
        received = { ...received, method: request.method, url: request.url, host: request.headers.host, body: Buffer.concat(chunks).toString('utf8') };
        if (request.url === '/slow') {
          return;
        }
        response.writeHead(201, 'Made', { 'content-type': 'text/plain', 'x-one': '1', 'set-cookie': ['a=1', 'b=2'] });
        response.end('hello');
      });
    });
    sockets = new WebSocketServer({ server, handleProtocols: protocols => [...protocols][0] ?? false });
    sockets.on('connection', (socket, request) => {
      received.origin = request.headers.origin;
      received.protocol = socket.protocol;
      socket.on('message', (data, binary) => {
        if (String(data) === 'close-me') {
          socket.close(4001, 'bye');
          return;
        }
        socket.send(data, { binary });
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterEach(async () => {
    sockets.clients.forEach(client => client.terminate());
    await new Promise(resolve => sockets.close(resolve));
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });

  it('should send the request to the dev server and return its response', async () => {
    const response = await adapter.fetch({
      port,
      method: 'POST',
      path: '/api?x=1',
      headers: [['content-type', 'text/plain']],
      body: new TextEncoder().encode('payload'),
      signal: new AbortController().signal,
    });

    expect(response.status).toBe(201);
    expect(response.statusText).toBe('Made');
    expect(response.headers).toEqual(expect.arrayContaining([['content-type', 'text/plain'], ['x-one', '1'], ['set-cookie', 'a=1'], ['set-cookie', 'b=2']]));
    await expect(read(response.body)).resolves.toBe('hello');
    expect(received).toMatchObject({ method: 'POST', url: '/api?x=1', body: 'payload', host: `127.0.0.1:${port}` });
  });

  it('should reject when the dev server is not there', async () => {
    await new Promise(resolve => server.close(resolve));

    await expect(adapter.fetch({ port, method: 'GET', path: '/', headers: [], body: new Uint8Array(), signal: new AbortController().signal })).rejects.toThrow();
  });

  it('should reject a request that is aborted', async () => {
    const controller = new AbortController();
    const pending = adapter.fetch({ port, method: 'GET', path: '/slow', headers: [], body: new Uint8Array(), signal: controller.signal });
    await rs.waitFor(() => expect(received.url).toBe('/slow'));

    controller.abort();

    await expect(pending).rejects.toThrow();
  });

  it('should relay text and binary messages over a WebSocket and keep its protocol and origin', async () => {
    const socket = adapter.openSocket(port, '/?token=1', ['vite-hmr']);
    const messages: [string, boolean][] = [];
    socket.onMessage((data, binary) => messages.push([Buffer.from(data).toString('utf8'), binary]));
    const opened = new Promise<void>(resolve => socket.onOpen(resolve));
    const closed = new Promise<[number, string]>(resolve => socket.onClose((code, reason) => resolve([code, reason])));
    await opened;

    socket.send(new TextEncoder().encode('ping'), false);
    socket.send(new Uint8Array([1, 2]), true);
    await rs.waitFor(() => expect(messages).toHaveLength(2));
    socket.send(new TextEncoder().encode('close-me'), false);

    expect(messages[0]).toEqual(['ping', false]);
    expect(messages[1]).toEqual(['\u0001\u0002', true]);
    expect(received).toMatchObject({ origin: `http://127.0.0.1:${port}`, protocol: 'vite-hmr' });
    await expect(closed).resolves.toEqual([4001, 'bye']);
  });

  it('should close its own end with a code that may go on the wire', async () => {
    const socket = adapter.openSocket(port, '/', []);
    const opened = new Promise<void>(resolve => socket.onOpen(resolve));
    const closed = new Promise<[number, string]>(resolve => socket.onClose((code, reason) => resolve([code, reason])));
    await opened;

    socket.close(1006, 'gone');

    await expect(closed).resolves.toEqual([1000, 'gone']);
  });

  it('should report an abnormal close for a socket that never opens, once', async () => {
    await new Promise(resolve => server.close(resolve));
    const socket = adapter.openSocket(port, '/', []);
    const closes: number[] = [];
    socket.onClose(code => closes.push(code));

    await rs.waitFor(() => expect(closes).toEqual([1006]));
  });
});
