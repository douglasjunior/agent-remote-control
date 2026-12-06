import {
  decodePreviewAck,
  decodePreviewFrame,
  encodePreviewAck,
  encodePreviewFrame,
  parsePreviewPayload,
  PREVIEW_CHUNK_BYTES,
  PREVIEW_FRAME_TYPES,
  PREVIEW_PROBE_PATH,
  PreviewAckCounter,
  type PreviewFrame,
  previewErrorFrameSchema,
  type PreviewRequestFrame,
  previewResponseFrameSchema,
  type PreviewResponseFrame,
  PreviewSendWindow,
  previewSocketCloseFrameSchema,
  type PreviewTargetFrame,
} from '@agent-remote-control/protocol/preview-frames';

import type { IPreviewChannel } from '../connection/server-connection.js';
import { i18n } from '../i18n/i18n.js';


export type PreviewRequestSink = {
  readonly onHead: (head: PreviewResponseFrame) => void;
  readonly onChunk: (bytes: Uint8Array) => void;
  readonly onEnd: () => void;
  readonly onError: (message: string, status?: number) => void;
};

export type PreviewSocketSink = {
  readonly onOpened: () => void;
  readonly onMessage: (data: Uint8Array, binary: boolean) => void;
  readonly onClose: (code: number, reason: string) => void;
};

export type PreviewTunnelEvents = {
  /** The host serves the target the tunnel named. */
  readonly onReady: () => void;
  /** The host refused the target or the connection; it closes the connection after this. */
  readonly onRefused: (message: string, status?: number) => void;
};

/**
 * The browser end of a preview connection: it names the preview the connection serves, then sends the requests and
 * WebSockets of the preview page and hands each answer to its sink. Both directions bound the body bytes in flight with
 * the window the other side acknowledges.
 */
export class PreviewTunnelClient {
  private readonly window = new PreviewSendWindow();
  private readonly acks = new PreviewAckCounter(bytes => this.channel.send(encodePreviewAck(bytes)));
  private readonly requests = new Map<number, PreviewRequestSink>();
  private readonly sockets = new Map<number, PreviewSocketSink>();
  private nextId = 1;
  private closed = false;

  constructor(
    private readonly channel: IPreviewChannel,
    private readonly target: PreviewTargetFrame,
    private readonly events: PreviewTunnelEvents,
  ) {}

  /** The channel opened: name the preview. */
  open(): void {
    this.channel.send(encodePreviewFrame(PREVIEW_FRAME_TYPES.target, 0, this.target));
  }

  /** The channel closed or the tunnel is done: every request and socket still waiting fails. */
  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.window.open();
    this.requests.forEach(sink => sink.onError(i18n.t('tunnel.closed', { ns: 'preview' })));
    this.sockets.forEach(sink => sink.onClose(1006, i18n.t('tunnel.closed', { ns: 'preview' })));
    this.requests.clear();
    this.sockets.clear();
    this.channel.close();
  }

  /** Sends a request and returns its id, which `cancel` takes. */
  request(head: PreviewRequestFrame, body: Uint8Array | null, sink: PreviewRequestSink): number {
    const id = this.allocate();
    this.requests.set(id, sink);
    void this.sendRequest(id, head, body);
    return id;
  }

  cancel(id: number): void {
    if (this.requests.delete(id) || this.sockets.delete(id)) {
      this.channel.send(encodePreviewFrame(PREVIEW_FRAME_TYPES.cancel, id));
    }
  }

  openSocket(path: string, protocols: readonly string[], sink: PreviewSocketSink): number {
    const id = this.allocate();
    this.sockets.set(id, sink);
    this.channel.send(encodePreviewFrame(PREVIEW_FRAME_TYPES.socketOpen, id, { path, protocols }));
    return id;
  }

  sendSocketMessage(id: number, data: Uint8Array, binary: boolean): void {
    if (this.sockets.has(id)) {
      const payload = new Uint8Array(data.length + 1);
      payload[0] = binary ? 1 : 0;
      payload.set(data, 1);
      void this.window.reserve(payload.length).then(() => this.sockets.has(id) && this.channel.send(encodePreviewFrame(PREVIEW_FRAME_TYPES.socketMessage, id, payload)));
    }
  }

  closeSocket(id: number, code: number, reason: string): void {
    if (this.sockets.has(id)) {
      this.channel.send(encodePreviewFrame(PREVIEW_FRAME_TYPES.socketClose, id, { code, reason: reason.slice(0, 120) }));
    }
  }

  /** Milliseconds the host takes to send its probe, 1 MiB through the connection; rejects when the probe fails. */
  probe(now: () => number = () => performance.now()): Promise<number> {
    return new Promise((resolve, reject) => {
      const started = now();
      this.request({ method: 'GET', path: PREVIEW_PROBE_PATH, headers: [] }, null, {
        onHead: () => undefined,
        onChunk: () => undefined,
        onEnd: () => resolve(now() - started),
        onError: message => reject(new Error(message)),
      });
    });
  }

  /** One binary frame of the host. */
  receive(data: ArrayBuffer): void {
    const frame = decodePreviewFrame(data);
    if (frame !== null && !this.closed) {
      this.apply(frame);
    }
  }

  private allocate(): number {
    const id = this.nextId;
    this.nextId = this.nextId >= 0xffff_ffff ? 1 : this.nextId + 1;
    return id;
  }

  private async sendRequest(id: number, head: PreviewRequestFrame, body: Uint8Array | null): Promise<void> {
    this.channel.send(encodePreviewFrame(PREVIEW_FRAME_TYPES.request, id, head));
    for (let offset = 0; body !== null && offset < body.length; offset += PREVIEW_CHUNK_BYTES) {
      const chunk = body.subarray(offset, offset + PREVIEW_CHUNK_BYTES);
      await this.window.reserve(chunk.length);
      if (!this.requests.has(id)) {
        return;
      }
      this.channel.send(encodePreviewFrame(PREVIEW_FRAME_TYPES.requestBody, id, chunk));
    }
    if (this.requests.has(id)) {
      this.channel.send(encodePreviewFrame(PREVIEW_FRAME_TYPES.requestEnd, id));
    }
  }

  private apply(frame: PreviewFrame): void {
    const { type, requestId, payload } = frame;
    switch (type) {
      case PREVIEW_FRAME_TYPES.ready:
        this.events.onReady();
        return;
      case PREVIEW_FRAME_TYPES.ack:
        this.window.acknowledge(decodePreviewAck(frame));
        return;
      case PREVIEW_FRAME_TYPES.response: {
        const head = parsePreviewPayload(previewResponseFrameSchema, frame);
        if (head !== null) {
          this.requests.get(requestId)?.onHead(head);
        }
        return;
      }
      case PREVIEW_FRAME_TYPES.responseBody:
        this.acks.consumed(payload.length);
        this.requests.get(requestId)?.onChunk(payload.slice());
        return;
      case PREVIEW_FRAME_TYPES.responseEnd: {
        const sink = this.requests.get(requestId);
        this.requests.delete(requestId);
        this.acks.flush();
        sink?.onEnd();
        return;
      }
      case PREVIEW_FRAME_TYPES.error:
        this.fail(frame);
        return;
      case PREVIEW_FRAME_TYPES.socketOpened:
        this.sockets.get(requestId)?.onOpened();
        return;
      case PREVIEW_FRAME_TYPES.socketMessage:
        this.acks.consumed(payload.length);
        if (payload.length >= 1) {
          this.sockets.get(requestId)?.onMessage(payload.slice(1), payload[0] === 1);
        }
        return;
      case PREVIEW_FRAME_TYPES.socketClose: {
        const sink = this.sockets.get(requestId);
        this.sockets.delete(requestId);
        const close = parsePreviewPayload(previewSocketCloseFrameSchema, frame);
        sink?.onClose(close?.code ?? 1006, close?.reason ?? '');
        return;
      }
      default:
    }
  }

  private fail(frame: PreviewFrame): void {
    const error = parsePreviewPayload(previewErrorFrameSchema, frame) ?? { message: i18n.t('tunnel.failed', { ns: 'preview' }) };
    if (frame.requestId === 0) {
      this.events.onRefused(error.message, error.status);
      return;
    }
    const sink = this.requests.get(frame.requestId);
    this.requests.delete(frame.requestId);
    sink?.onError(error.message, error.status);
  }
}
