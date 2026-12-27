import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { type RawData, WebSocket, WebSocketServer } from 'ws';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import type { IClientConnection, IClientTransportPort } from '../ports/client-transport.port.js';
import { parseJsonMessage } from '../utils/json-message.util.js';


const WS_PATH = '/ws';
const MAX_PAYLOAD_BYTES = 256 * 1024;

class WsClientConnection implements IClientConnection {
  readonly id = randomUUID();

  constructor(private readonly socket: WebSocket, readonly crossOrigin: string | undefined, readonly fromNetwork: boolean) {}

  send(event: ServerEvent): void {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(event));
    }
  }

  onMessage(listener: (data: unknown) => void): () => void {
    const handler = (raw: RawData) => listener(parseJsonMessage(raw.toString()));
    this.socket.on('message', handler);
    return () => this.socket.off('message', handler);
  }

  onClose(listener: () => void): () => void {
    this.socket.on('close', listener);
    return () => this.socket.off('close', listener);
  }

  close(code?: number, reason?: string): void {
    this.socket.close(code, reason);
  }
}

@Injectable()
export class WsClientTransportAdapter implements IClientTransportPort, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WsClientTransportAdapter.name);
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  private readonly listeners = new Set<(connection: IClientConnection) => void>();
  private readonly onUpgrade = (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    this.handleUpgrade(request, socket, head);
  };

  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  onConnection(listener: (connection: IClientConnection) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onModuleInit(): void {
    this.httpAdapterHost.httpAdapter.getHttpServer().on('upgrade', this.onUpgrade);
  }

  async onModuleDestroy(): Promise<void> {
    this.httpAdapterHost.httpAdapter.getHttpServer().off('upgrade', this.onUpgrade);
    for (const client of this.server.clients) {
      client.terminate();
    }
    await new Promise<void>(done => this.server.close(() => done()));
  }

  private handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    // `new URL` throws on a request path such as `//`, and an exception in this listener ends the process.
    const pathname = (request.url ?? '/').split('?', 1)[0];
    if (pathname !== WS_PATH) {
      socket.destroy();
      return;
    }
    const { origin, host } = request.headers;
    const sameOrigin = this.isSameOrigin(origin, host);
    if (!sameOrigin && !(origin && this.allowedOrigins().has(origin))) {
      this.logger.warn(`ws_origin_rejected: origin=${origin ?? '(none)'}`);
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    this.server.handleUpgrade(request, socket, head, (webSocket) => {
      // ws reports a frame it refuses (over MAX_PAYLOAD_BYTES, malformed) as an error, thrown without a listener.
      webSocket.on('error', error => this.logger.warn(`ws_socket_error: ${error.message}`));
      const connection = new WsClientConnection(webSocket, sameOrigin ? undefined : origin, !this.isLoopback(request.socket.remoteAddress));
      for (const listener of this.listeners) {
        listener(connection);
      }
    });
  }

  private isLoopback(address: string | undefined): boolean {
    return address === '::1' || /^(::ffff:)?127\./.test(address ?? '');
  }

  /** Read on every upgrade, so a changed `WEB_ALLOWED_ORIGINS` applies to the next connection. */
  private allowedOrigins(): ReadonlySet<string> {
    const origins = this.settings.get('WEB_ALLOWED_ORIGINS')
      .split(',')
      .map(origin => origin.trim().replace(/\/+$/, ''))
      .filter(origin => origin.length > 0);
    return new Set(origins);
  }

  /** An absent or malformed `Origin` is rejected: browsers always send it on a WebSocket upgrade. */
  private isSameOrigin(origin: string | undefined, host: string | undefined): boolean {
    if (!origin || host === undefined) {
      return false;
    }
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
}
