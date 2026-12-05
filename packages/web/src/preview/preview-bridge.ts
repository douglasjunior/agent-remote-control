import type { PreviewTunnelClient } from './preview-tunnel-client.js';


const REQUEST_ID = /^r\d+$/;
const SOCKET_ID = /^s\d+$/;
const MAX_METHOD_LENGTH = 16;
const MAX_PATH_LENGTH = 8192;
const MAX_PROTOCOLS = 8;
const MAX_HEADERS = 200;
const MAX_SOCKET_TEXT = 200 * 1024;

type Message = Record<string, unknown> & { readonly arcPreview: 1; readonly type: string };

function isMessage(data: unknown): data is Message {
  return typeof data === 'object' && data !== null && (data as Message).arcPreview === 1 && typeof (data as Message).type === 'string';
}

function isHeaders(value: unknown): value is [string, string][] {
  return Array.isArray(value) && value.length <= MAX_HEADERS && value.every(pair => Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string' && typeof pair[1] === 'string');
}

export type PreviewBridgeOptions = {
  /** The origin the preview pages load from; a message from any other origin is dropped. */
  readonly previewOrigin: string;
  readonly tunnel: PreviewTunnelClient;
  /** The hidden page that relays the service worker's requests. */
  readonly relayWindow: () => Window | null;
  /** The visible page of the preview, whose WebSockets go through the tunnel. */
  readonly frameWindow: () => Window | null;
  readonly onRelayReady: () => void;
};

/**
 * The app page's end of the preview origin: it takes messages from the two frames of the preview and nothing else, and
 * turns them into requests and sockets of the tunnel. The preview runs code the agents wrote, so what it can send is
 * checked field by field and limited to those: it cannot reach the web channel, the access token or any other command.
 */
export class PreviewBridge {
  private readonly requests = new Map<string, number>();
  private readonly sockets = new Map<string, number>();

  constructor(private readonly options: PreviewBridgeOptions) {}

  /** Cancels everything in flight, for a preview that closes. */
  dispose(): void {
    this.requests.forEach(id => this.options.tunnel.cancel(id));
    this.sockets.forEach(id => this.options.tunnel.cancel(id));
    this.requests.clear();
    this.sockets.clear();
  }

  handle(event: MessageEvent): void {
    if (event.origin !== this.options.previewOrigin || !isMessage(event.data)) {
      return;
    }
    const message = event.data;
    if (event.source !== null && event.source === this.options.relayWindow()) {
      this.fromRelay(message, event.source as Window);
    } else if (event.source !== null && event.source === this.options.frameWindow()) {
      this.fromFrame(message, event.source as Window);
    }
  }

  private fromRelay(message: Message, relay: Window): void {
    if (message.type === 'relay.ready') {
      this.options.onRelayReady();
    } else if (message.type === 'request') {
      this.openRequest(message, relay);
    } else if (message.type === 'cancel' && typeof message.id === 'string') {
      const id = this.requests.get(message.id);
      this.requests.delete(message.id);
      if (id !== undefined) {
        this.options.tunnel.cancel(id);
      }
    }
  }

  private openRequest(message: Message, relay: Window): void {
    const { id, method, path, headers, body } = message;
    if (
      typeof id !== 'string' || !REQUEST_ID.test(id) || this.requests.has(id)
      || typeof method !== 'string' || method.length === 0 || method.length > MAX_METHOD_LENGTH
      || typeof path !== 'string' || path.length === 0 || path.length > MAX_PATH_LENGTH
      || !isHeaders(headers) || !(body === undefined || body === null || body instanceof ArrayBuffer)
    ) {
      return;
    }
    const post = (answer: Record<string, unknown>, transfer: Transferable[] = []) => relay.postMessage({ arcPreview: 1, id, ...answer }, this.options.previewOrigin, transfer);
    const finish = () => this.requests.delete(id);
    this.requests.set(id, this.options.tunnel.request({ method, path, headers }, body ? new Uint8Array(body) : null, {
      onHead: head => post({ type: 'response.head', ...head }),
      onChunk: (bytes) => {
        const copy = bytes.slice().buffer;
        post({ type: 'response.chunk', bytes: copy }, [copy]);
      },
      onEnd: () => {
        finish();
        post({ type: 'response.end' });
      },
      onError: (reason, status) => {
        finish();
        post({ type: 'response.error', message: reason, status });
      },
    }));
  }

  private fromFrame(message: Message, frame: Window): void {
    const { id } = message;
    if (typeof id !== 'string' || !SOCKET_ID.test(id)) {
      return;
    }
    if (message.type === 'socket.open') {
      this.openSocket(id, message, frame);
      return;
    }
    const socket = this.sockets.get(id);
    if (socket === undefined) {
      return;
    }
    if (message.type === 'socket.send' && typeof message.binary === 'boolean') {
      this.sendSocketMessage(socket, message.data, message.binary);
    } else if (message.type === 'socket.close') {
      this.options.tunnel.closeSocket(socket, typeof message.code === 'number' ? message.code : 1000, typeof message.reason === 'string' ? message.reason : '');
    }
  }

  private sendSocketMessage(socket: number, data: unknown, binary: boolean): void {
    if (binary && data instanceof ArrayBuffer) {
      this.options.tunnel.sendSocketMessage(socket, new Uint8Array(data), true);
    } else if (!binary && typeof data === 'string' && data.length <= MAX_SOCKET_TEXT) {
      this.options.tunnel.sendSocketMessage(socket, new TextEncoder().encode(data), false);
    }
  }

  private openSocket(id: string, message: Message, frame: Window): void {
    const { path, protocols } = message;
    if (
      this.sockets.has(id) || typeof path !== 'string' || path.length === 0 || path.length > MAX_PATH_LENGTH
      || !Array.isArray(protocols) || protocols.length > MAX_PROTOCOLS || !protocols.every(protocol => typeof protocol === 'string')
    ) {
      return;
    }
    const post = (answer: Record<string, unknown>) => frame.postMessage({ arcPreview: 1, id, ...answer }, this.options.previewOrigin);
    this.sockets.set(id, this.options.tunnel.openSocket(path, protocols, {
      onOpened: () => post({ type: 'socket.opened' }),
      onMessage: (data, binary) => post({ type: 'socket.message', binary, data: binary ? data.slice().buffer : new TextDecoder().decode(data) }),
      onClose: (code, reason) => {
        this.sockets.delete(id);
        post({ type: 'socket.close', code, reason });
      },
    }));
  }
}
