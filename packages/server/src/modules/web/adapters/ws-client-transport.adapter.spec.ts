import { Logger } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { createServer, type Server } from 'node:http';
import { type AddressInfo, connect } from 'node:net';
import { WebSocket } from 'ws';

import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WsClientTransportAdapter } from './ws-client-transport.adapter.js';


describe('WsClientTransportAdapter', () => {
  let httpServer: Server;
  let adapter: WsClientTransportAdapter;
  let port: number;
  let connections: IClientConnection[];
  const clients: WebSocket[] = [];
  let settings: StubRuntimeSettings;

  const open = (path: string, origin?: string) => {
    const client = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers: origin ? { origin } : {} });
    clients.push(client);
    return client;
  };
  const outcome = (client: WebSocket) =>
    new Promise<string>((done) => {
      client.once('open', () => done('open'));
      client.once('unexpected-response', (_req, res) => done(`http-${res.statusCode}`));
      client.once('error', () => done('error'));
    });

  /** Sends the path as is, which the `ws` client would refuse or normalize, and resolves once the server drops the socket. */
  const upgradeRaw = (path: string) =>
    new Promise<void>((done) => {
      const socket = connect(port, '127.0.0.1', () => {
        socket.write(`GET ${path} HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
      });
      socket.once('close', () => done());
      socket.resume();
    });

  beforeEach(async () => {
    settings = new StubRuntimeSettings({ WEB_ALLOWED_ORIGINS: 'http://localhost:5173' });
    httpServer = createServer((_req, res) => res.end());
    await new Promise<void>(done => httpServer.listen(0, '127.0.0.1', done));
    port = (httpServer.address() as AddressInfo).port;
    adapter = new WsClientTransportAdapter({ httpAdapter: { getHttpServer: () => httpServer } } as HttpAdapterHost, settings);
    connections = [];
    adapter.onConnection(connection => connections.push(connection));
    adapter.onModuleInit();
  });

  afterEach(async () => {
    rs.restoreAllMocks();
    for (const client of clients.splice(0)) {
      client.terminate();
    }
    await adapter.onModuleDestroy();
    await new Promise<void>(done => httpServer.close(() => done()));
  });

  it('should accept a same-origin upgrade on /ws', async () => {
    const client = open('/ws', `http://127.0.0.1:${port}`);

    expect(await outcome(client)).toBe('open');
    expect(connections).toHaveLength(1);
    expect(connections[0].crossOrigin).toBeUndefined();
    expect(connections[0].fromNetwork).toBe(false);
  });

  it('should accept an origin listed in WEB_ALLOWED_ORIGINS and remember it on the connection', async () => {
    expect(await outcome(open('/ws', 'http://localhost:5173'))).toBe('open');
    expect(connections[0].crossOrigin).toBe('http://localhost:5173');
  });

  it('should reject a foreign origin with 403', async () => {
    expect(await outcome(open('/ws', 'http://evil.test'))).toBe('http-403');
    expect(connections).toHaveLength(0);
  });

  it('should reject the same hostname on another port and a malformed origin', async () => {
    expect(await outcome(open('/ws', `http://127.0.0.1:${port + 1}`))).toBe('http-403');
    expect(await outcome(open('/ws', 'not a url'))).toBe('http-403');
  });

  describe('the list in WEB_ALLOWED_ORIGINS', () => {
    it('should ignore spaces, empty entries and trailing slashes', async () => {
      settings.set('WEB_ALLOWED_ORIGINS', ' http://localhost:5173/ , ,http://other.test ');

      expect(await outcome(open('/ws', 'http://localhost:5173'))).toBe('open');
      expect(await outcome(open('/ws', 'http://other.test'))).toBe('open');
      expect(await outcome(open('/ws', 'http://evil.test'))).toBe('http-403');
    });

    it('should let only the same origin in when it is empty, from the next upgrade after a change', async () => {
      expect(await outcome(open('/ws', 'http://localhost:5173'))).toBe('open');
      settings.set('WEB_ALLOWED_ORIGINS', '');

      expect(await outcome(open('/ws', 'http://localhost:5173'))).toBe('http-403');
      expect(await outcome(open('/ws', `http://127.0.0.1:${port}`))).toBe('open');
    });
  });

  it('should reject an upgrade without an origin', async () => {
    expect(await outcome(open('/ws'))).toBe('http-403');
  });

  it('should not upgrade other paths', async () => {
    expect(await outcome(open('/other', `http://127.0.0.1:${port}`))).toBe('error');
    expect(connections).toHaveLength(0);
  });

  it.each(['//', '//?x=1', 'http://['])('should drop only the socket of an upgrade to the malformed path %s', async (path) => {
    const connected = open('/ws', `http://127.0.0.1:${port}`);
    await outcome(connected);

    await upgradeRaw(path);

    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200);
    expect(await outcome(open('/ws', `http://127.0.0.1:${port}`))).toBe('open');
    expect(connected.readyState).toBe(WebSocket.OPEN);
  });

  it('should ignore the query of the path', async () => {
    expect(await outcome(open('/ws?x=1', `http://127.0.0.1:${port}`))).toBe('open');
  });

  it('should survive a frame over the payload limit, closing only that socket', async () => {
    const warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const offender = open('/ws', `http://127.0.0.1:${port}`);
    await outcome(offender);
    const closeCode = new Promise<number>(done => offender.once('close', done));

    offender.send('x'.repeat(256 * 1024 + 1));

    expect(await closeCode).toBe(1009);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('ws_socket_error'));
    expect(await outcome(open('/ws', `http://127.0.0.1:${port}`))).toBe('open');
  });

  it('should forward parsed JSON and raw text, send events and propagate close', async () => {
    const client = open('/ws', `http://127.0.0.1:${port}`);
    await outcome(client);
    const connection = connections[0];
    const received: unknown[] = [];
    const unsubscribe = connection.onMessage(data => received.push(data));
    const closed = new Promise<void>(done => connection.onClose(done));
    const incoming = new Promise<string>(done => client.once('message', raw => done(raw.toString())));

    client.send(JSON.stringify({ type: 'auth', token: 't' }));
    client.send('not json');
    await rs.waitFor(() => expect(received).toHaveLength(2));
    connection.send({ type: 'auth.ok' });

    expect(received).toEqual([{ type: 'auth', token: 't' }, 'not json']);
    expect(await incoming).toBe('{"type":"auth.ok"}');

    unsubscribe();
    client.close();
    await closed;
    connection.send({ type: 'auth.ok' });
  });

  it('should stop notifying a close listener after it unsubscribes', async () => {
    const client = open('/ws', `http://127.0.0.1:${port}`);
    await outcome(client);
    const connection = connections[0];
    let closes = 0;
    const unsubscribe = connection.onClose(() => closes++);
    const serverClosed = new Promise<void>(done => connection.onClose(done));
    unsubscribe();

    client.close();
    await serverClosed;

    expect(closes).toBe(0);
  });

  it('should close the connection from the server with a code', async () => {
    const client = open('/ws', `http://127.0.0.1:${port}`);
    await outcome(client);
    const closeCode = new Promise<number>(done => client.once('close', done));

    connections[0].close(4401, 'unauthorized');

    expect(await closeCode).toBe(4401);
  });

  it('should stop notifying a listener after it unsubscribes', async () => {
    const extra: IClientConnection[] = [];
    const unsubscribe = adapter.onConnection(connection => extra.push(connection));
    unsubscribe();

    await outcome(open('/ws', `http://127.0.0.1:${port}`));

    expect(extra).toHaveLength(0);
  });
});
