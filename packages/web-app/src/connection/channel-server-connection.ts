import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { parseServerEvent, type ServerEvent } from '@agent-remote-control/protocol/server-event';

import type { TokenSource } from './access-token-store.js';
import type { ConnectionStatus, ConnectionTransport, IServerConnection } from './server-connection.js';


const INITIAL_BACKOFF_MS = 500;
const MAX_BACKOFF_MS = 10_000;
/** How often an authenticated connection asks the server for a `pong`. */
const HEARTBEAT_INTERVAL_MS = 5_000;
/**
 * How long a `ping` may go unanswered before the connection counts as lost: a network that vanishes (Wi-Fi to mobile,
 * no signal) closes no socket. Counted from the ping, so the timers a background tab slows down drop nothing. Anything
 * the server sends answers it, a part of a long message included: the `pong` waits behind that message.
 */
const HEARTBEAT_TIMEOUT_MS = 10_000;

export type ChannelCloseReason = 'closed' | 'unauthorized' | 'incompatible' | 'untrusted';

/** What a channel reports while it lives; reports of a channel the connection replaced are ignored. */
export type ChannelHandlers = {
  readonly onOpen: () => void;
  /** One whole JSON message from the server. */
  readonly onMessage: (text: string) => void;
  /** A part of a message arrived, so the server answers while the rest is on its way. */
  readonly onProgress: () => void;
  readonly onClose: (reason: ChannelCloseReason) => void;
  readonly onTransport: (transport: ConnectionTransport) => void;
};

/** One attempt to reach the server, carrying text messages; `close` ends it without reporting back. */
export type ServerChannel = {
  send(text: string): void;
  close(): void;
};

/**
 * The connection rules every transport shares: authenticate first with the access token, queue commands until
 * `auth.ok`, validate every event, check the server still answers, stop on a rejected token and reconnect otherwise
 * with exponential backoff, at once when the page becomes visible again.
 */
export abstract class ChannelServerConnection implements IServerConnection {
  private channel: ServerChannel | null = null;
  private attemptId = 0;
  private status: ConnectionStatus = 'closed';
  private currentTransport: ConnectionTransport;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private pingSentAt: number | null = null;
  private queue: ClientCommand[] = [];
  private readonly eventListeners = new Set<(event: ServerEvent) => void>();
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();
  private readonly transportListeners = new Set<(transport: ConnectionTransport) => void>();
  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && this.retryTimer) {
      this.clearRetry();
      this.open();
    }
  };

  protected constructor(protected readonly tokens: TokenSource, transport: ConnectionTransport) {
    this.currentTransport = transport;
  }

  /** Opens one attempt with the access token it authenticates with, reporting through the handlers. */
  protected abstract openChannel(token: string, handlers: ChannelHandlers): ServerChannel;

  get transport(): ConnectionTransport {
    return this.currentTransport;
  }

  connect(): void {
    this.clearRetry();
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.open();
  }

  disconnect(): void {
    this.stop('closed');
  }

  hasAccessToken(): boolean {
    return this.tokens.load() !== null;
  }

  setAccessToken(token: string): void {
    this.tokens.store(token);
  }

  send(command: ClientCommand): void {
    if (this.status === 'open' && this.channel) {
      this.channel.send(JSON.stringify(command));
      return;
    }
    this.queue.push(command);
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

  private open(): void {
    const token = this.tokens.read();
    if (!token) {
      this.rejectCredentials();
      return;
    }
    this.stopHeartbeat();
    this.setStatus('connecting');
    const id = ++this.attemptId;
    const live = () => id === this.attemptId && this.channel !== null;
    this.channel = this.openChannel(token, {
      onOpen: () => live() && this.channel!.send(JSON.stringify({ type: 'auth', token })),
      onMessage: text => live() && this.handleMessage(text),
      onProgress: () => live() && this.heardFromServer(),
      onClose: reason => live() && this.handleClose(reason),
      onTransport: transport => live() && this.setTransport(transport),
    });
  }

  private handleMessage(text: string): void {
    this.heardFromServer();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      console.warn('Dropped a frame that is not JSON');
      return;
    }
    const result = parseServerEvent(parsed);
    if (!result.ok) {
      console.warn('Dropped an invalid server event', result.error);
      return;
    }
    const event = result.value;
    if (event.type === 'auth.ok') {
      this.attempt = 0;
      this.setStatus('open');
      this.flushQueue();
      this.startHeartbeat();
      return;
    }
    if (event.type === 'pong') {
      return;
    }
    if (event.type === 'auth.failed') {
      this.rejectCredentials();
      return;
    }
    this.eventListeners.forEach(listener => listener(event));
  }

  private handleClose(reason: ChannelCloseReason): void {
    this.stopHeartbeat();
    this.channel = null;
    if (reason === 'unauthorized') {
      this.rejectCredentials();
      return;
    }
    if (reason !== 'closed') {
      this.queue = [];
      this.setStatus(reason);
      return;
    }
    this.setStatus('closed');
    const delay = Math.min(INITIAL_BACKOFF_MS * 2 ** this.attempt, MAX_BACKOFF_MS);
    this.attempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.open();
    }, delay);
  }

  private rejectCredentials(): void {
    this.queue = [];
    this.tokens.clear();
    this.closeChannel();
    this.setStatus('unauthorized');
  }

  private closeChannel(): void {
    this.stopHeartbeat();
    const channel = this.channel;
    this.channel = null;
    channel?.close();
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeat = setInterval(() => this.beat(), HEARTBEAT_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    this.pingSentAt = null;
  }

  private heardFromServer(): void {
    this.pingSentAt = null;
  }

  /** Sends a ping when none is pending, and drops the connection when the pending one went unanswered too long. */
  private beat(): void {
    if (this.pingSentAt === null) {
      this.pingSentAt = Date.now();
      this.channel!.send(JSON.stringify({ type: 'ping' }));
      return;
    }
    if (Date.now() - this.pingSentAt >= HEARTBEAT_TIMEOUT_MS) {
      this.closeChannel();
      this.handleClose('closed');
    }
  }

  private flushQueue(): void {
    const pending = this.queue;
    this.queue = [];
    pending.forEach(command => this.channel!.send(JSON.stringify(command)));
  }

  private clearRetry(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  /** Drops the channel and the retry, and reports `status` as the state the connection rests in. */
  protected stop(status: ConnectionStatus): void {
    this.clearRetry();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.closeChannel();
    this.setStatus(status);
  }

  protected setStatus(status: ConnectionStatus): void {
    if (this.status === status) {
      return;
    }
    this.status = status;
    this.statusListeners.forEach(listener => listener(status));
  }

  private setTransport(transport: ConnectionTransport): void {
    if (this.currentTransport === transport) {
      return;
    }
    this.currentTransport = transport;
    this.transportListeners.forEach(listener => listener(transport));
  }
}
