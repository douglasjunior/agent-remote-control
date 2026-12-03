import { decodePreviewFrame, encodePreviewFrame, type PreviewFrame, type PreviewFrameType } from '@agent-remote-control/protocol/preview-frames';

import type { IPreviewConnection, IPreviewTransportPort } from '../ports/preview-transport.port.js';
import type {
  IPreviewUpstreamPort,
  IPreviewUpstreamSocket,
  PreviewUpstreamRequest,
  PreviewUpstreamResponse,
} from '../ports/preview-upstream.port.js';


/** A browser's preview connection in memory: `receive` plays a frame of the browser, `frames` are what the host sent. */
export class StubPreviewConnection implements IPreviewConnection {
  readonly sent: Uint8Array[] = [];
  closed = false;
  relayed: boolean | undefined = false;
  private frameListener?: (frame: Uint8Array) => void;
  private closeListener?: () => void;

  sendFrame(frame: Uint8Array): void {
    this.sent.push(frame);
  }

  onFrame(listener: (frame: Uint8Array) => void): () => void {
    this.frameListener = listener;
    return () => undefined;
  }

  onClose(listener: () => void): () => void {
    this.closeListener = listener;
    return () => undefined;
  }

  isRelayed(): boolean | undefined {
    return this.relayed;
  }

  close(): void {
    this.closed = true;
  }

  receive(type: PreviewFrameType, requestId: number, payload?: Uint8Array | object): void {
    this.frameListener?.(encodePreviewFrame(type, requestId, payload));
  }

  receiveBytes(bytes: Uint8Array): void {
    this.frameListener?.(bytes);
  }

  emitClose(): void {
    this.closeListener?.();
  }

  get frames(): PreviewFrame[] {
    return this.sent.map(bytes => decodePreviewFrame(bytes)!);
  }

  /** The JSON payload of the frames of a type, in order. */
  json(type: PreviewFrameType, requestId?: number): unknown[] {
    return this.frames
      .filter(frame => frame.type === type && (requestId === undefined || frame.requestId === requestId))
      .map(frame => JSON.parse(new TextDecoder().decode(frame.payload)));
  }

  /** The bytes of the frames of a type for a request, joined. */
  body(type: PreviewFrameType, requestId: number): Buffer {
    return Buffer.concat(this.frames.filter(frame => frame.type === type && frame.requestId === requestId).map(frame => Buffer.from(frame.payload)));
  }

  types(requestId?: number): PreviewFrameType[] {
    return this.frames.filter(frame => requestId === undefined || frame.requestId === requestId).map(frame => frame.type);
  }
}

export class StubPreviewTransport implements IPreviewTransportPort {
  private readonly listeners = new Set<(connection: IPreviewConnection) => void>();

  onConnection(listener: (connection: IPreviewConnection) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  connect(connection: IPreviewConnection): void {
    this.listeners.forEach(listener => listener(connection));
  }

  get listening(): number {
    return this.listeners.size;
  }
}

export class StubPreviewUpstreamSocket implements IPreviewUpstreamSocket {
  readonly sent: [string, boolean][] = [];
  closedWith?: [number, string];
  private openListener?: () => void;
  private messageListener?: (data: Uint8Array, binary: boolean) => void;
  private closeListener?: (code: number, reason: string) => void;

  constructor(readonly port: number, readonly path: string, readonly protocols: readonly string[]) {}

  send(data: Uint8Array, binary: boolean): void {
    this.sent.push([Buffer.from(data).toString('utf8'), binary]);
  }

  close(code: number, reason: string): void {
    this.closedWith = [code, reason];
  }

  onOpen(listener: () => void): void {
    this.openListener = listener;
  }

  onMessage(listener: (data: Uint8Array, binary: boolean) => void): void {
    this.messageListener = listener;
  }

  onClose(listener: (code: number, reason: string) => void): void {
    this.closeListener = listener;
  }

  emitOpen(): void {
    this.openListener?.();
  }

  emitMessage(data: Uint8Array, binary: boolean): void {
    this.messageListener?.(data, binary);
  }

  emitClose(code: number, reason: string): void {
    this.closeListener?.(code, reason);
  }
}

export class StubPreviewUpstream implements IPreviewUpstreamPort {
  readonly requests: PreviewUpstreamRequest[] = [];
  readonly sockets: StubPreviewUpstreamSocket[] = [];
  /** What the dev server answers; `body` may be any async iterable. */
  response: (request: PreviewUpstreamRequest) => Promise<PreviewUpstreamResponse> = async () => ({
    status: 200,
    statusText: 'OK',
    headers: [['content-type', 'text/plain']],
    body: bytesOf(new TextEncoder().encode('upstream')),
  });

  fetch(request: PreviewUpstreamRequest): Promise<PreviewUpstreamResponse> {
    this.requests.push(request);
    return this.response(request);
  }

  openSocket(port: number, path: string, protocols: readonly string[]): IPreviewUpstreamSocket {
    const socket = new StubPreviewUpstreamSocket(port, path, protocols);
    this.sockets.push(socket);
    return socket;
  }
}

export async function* bytesOf(...chunks: Uint8Array[]): AsyncGenerator<Uint8Array> {
  for (const chunk of chunks) {
    yield chunk;
  }
}
