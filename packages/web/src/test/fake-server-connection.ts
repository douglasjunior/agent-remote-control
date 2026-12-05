import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';

import type { ConnectionStatus, ConnectionTransport, IPreviewChannel, IServerConnection, PreviewChannelHandlers } from '../connection/server-connection.js';


/** A preview channel a spec drives: `handlers` are what the host side would call, `sent` the frames the page sent. */
export class FakePreviewChannel implements IPreviewChannel {
  readonly sent: Uint8Array[] = [];
  closed = false;

  constructor(readonly handlers: PreviewChannelHandlers) {}

  send(frame: Uint8Array): void {
    this.sent.push(frame);
  }

  close(): void {
    this.closed = true;
  }
}

export class FakeServerConnection implements IServerConnection {
  readonly previewChannels: FakePreviewChannel[] = [];
  readonly sent: ClientCommand[] = [];
  connectCalls = 0;
  disconnectCalls = 0;
  /** Starts with a token, so a spec mounts signed in unless it clears it. */
  accessToken: string | null = 'token';
  transport: ConnectionTransport = 'websocket';
  private readonly eventListeners = new Set<(event: ServerEvent) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
  private readonly transportListeners = new Set<(transport: ConnectionTransport) => void>();

  connect(): void {
    this.connectCalls += 1;
  }

  disconnect(): void {
    this.disconnectCalls += 1;
  }

  hasAccessToken(): boolean {
    return this.accessToken !== null;
  }

  setAccessToken(token: string): void {
    this.accessToken = token;
  }

  send(command: ClientCommand): void {
    this.sent.push(command);
  }

  onEvent(listener: (event: ServerEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  onTransport(listener: (transport: ConnectionTransport) => void): () => void {
    this.transportListeners.add(listener);
    return () => this.transportListeners.delete(listener);
  }

  openPreviewChannel(handlers: PreviewChannelHandlers): IPreviewChannel {
    const channel = new FakePreviewChannel(handlers);
    this.previewChannels.push(channel);
    return channel;
  }

  emitEvent(event: ServerEvent): void {
    this.eventListeners.forEach(listener => listener(event));
  }

  emitStatus(status: ConnectionStatus): void {
    this.statusListeners.forEach(listener => listener(status));
  }

  emitTransport(transport: ConnectionTransport): void {
    this.transport = transport;
    this.transportListeners.forEach(listener => listener(transport));
  }
}
