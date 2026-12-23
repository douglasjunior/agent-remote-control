import { PREVIEW_PAGE_SCRIPT_PATH } from '@agent-remote-control/protocol/preview';
import {
  decodePreviewAck,
  decodePreviewFrame,
  encodePreviewAck,
  encodePreviewFrame,
  parsePreviewPayload,
  PREVIEW_CHUNK_BYTES,
  PREVIEW_PROBE_BYTES,
  PREVIEW_PROBE_PATH,
  PREVIEW_FRAME_TYPES,
  PreviewAckCounter,
  type PreviewFrame,
  previewRequestFrameSchema,
  type PreviewRequestFrame,
  PreviewSendWindow,
  previewSocketCloseFrameSchema,
  previewSocketOpenFrameSchema,
  previewTargetFrameSchema,
  type PreviewTargetFrame,
  type PreviewErrorFrame,
  type PreviewResponseFrame,
} from '@agent-remote-control/protocol/preview-frames';
import { Logger } from '@nestjs/common';
import { pipeline, Readable } from 'node:stream';
import { createGzip } from 'node:zlib';

import type { IPreviewBundlePort } from '../ports/preview-bundle.port.js';
import type { IPreviewConnection } from '../ports/preview-transport.port.js';
import type { IPreviewUpstreamPort, IPreviewUpstreamSocket } from '../ports/preview-upstream.port.js';
import {
  downstreamResponseHeaders,
  gzipBytes,
  headerValue,
  isCompressible,
  isSafeRequestPath,
  MIN_COMPRESSED_BYTES,
  upstreamRequestHeaders,
} from '../utils/preview-http.util.js';
import { insertPageScript, PREVIEW_PAGE_SCRIPT, takesPageScript } from '../utils/preview-page-script.util.js';
import { isDocumentRequest, RESTARTING_PAGE_HTML, RESTARTING_PAGE_STATUS } from '../utils/preview-restarting-page.util.js';

import { PreviewPageScriptTransform } from './preview-page-script-transform.js';
import type { PreviewRunsService } from './preview-runs.service.js';
import type { PreviewTargetService } from './preview-target.service.js';


export const MAX_CONCURRENT_REQUESTS = 64;
export const MAX_REQUEST_BODY_BYTES = 8 * 1024 * 1024;
export const MAX_SOCKETS = 16;
/** A WebSocket message the preview carries must fit one data channel message. */
const MAX_SOCKET_MESSAGE_BYTES = 200 * 1024;
const RELAY_MESSAGE = 'Preview needs a direct connection: this one goes through a relay.';
const CLOSE_TOO_BIG = 1009;

type PendingRequest = { readonly head: PreviewRequestFrame; readonly chunks: Uint8Array[]; size: number };
type ServedTarget = { readonly folder: string; readonly mode: PreviewTargetFrame['mode']; readonly service: string };
type ResponseBody = AsyncIterable<Uint8Array> | Uint8Array;

export type PreviewTunnelDependencies = {
  readonly targets: PreviewTargetService;
  readonly runs: PreviewRunsService;
  readonly bundles: IPreviewBundlePort;
  readonly upstream: IPreviewUpstreamPort;
};

/**
 * One browser's preview connection. It serves one web service of a preview, named by the first frame: a bundled one from
 * the files of its build, a dev one from its server on loopback, with its WebSockets. Every other path to the host is shut:
 * a request only ever reaches the folder or port the target resolved to. A connection that goes through a TURN relay is
 * refused, since a preview over the relay would crowd out the conversation.
 */
export class PreviewTunnelSession {
  private readonly logger = new Logger(PreviewTunnelSession.name);
  private readonly window = new PreviewSendWindow();
  private readonly acks = new PreviewAckCounter(bytes => this.connection.sendFrame(encodePreviewAck(bytes)));
  private readonly pending = new Map<number, PendingRequest>();
  private readonly active = new Map<number, AbortController>();
  private readonly sockets = new Map<number, IPreviewUpstreamSocket>();
  private target?: ServedTarget;
  private resolving = false;
  private closed = false;

  constructor(private readonly connection: IPreviewConnection, private readonly dependencies: PreviewTunnelDependencies) {
    connection.onFrame(bytes => void this.handle(bytes));
    connection.onClose(() => this.end());
  }

  private async handle(bytes: Uint8Array): Promise<void> {
    const frame = decodePreviewFrame(bytes);
    if (frame === null || this.closed) {
      return;
    }
    try {
      await this.apply(frame);
    } catch (error) {
      this.logger.warn(`preview_frame_failed: ${error instanceof Error ? error.message : String(error)}`);
      this.refuse('The preview failed', 500);
    }
  }

  private async apply(frame: PreviewFrame): Promise<void> {
    if (frame.type === PREVIEW_FRAME_TYPES.ack) {
      this.window.acknowledge(decodePreviewAck(frame));
      return;
    }
    if (frame.type === PREVIEW_FRAME_TYPES.target) {
      await this.resolveTarget(frame);
      return;
    }
    if (this.target === undefined) {
      this.refuse('Name the preview first', 400);
      return;
    }
    switch (frame.type) {
      case PREVIEW_FRAME_TYPES.request:
        this.receiveHead(frame);
        return;
      case PREVIEW_FRAME_TYPES.requestBody:
        this.receiveBody(frame);
        return;
      case PREVIEW_FRAME_TYPES.requestEnd:
        this.finishRequest(frame.requestId);
        return;
      case PREVIEW_FRAME_TYPES.cancel:
        this.cancel(frame.requestId);
        return;
      case PREVIEW_FRAME_TYPES.socketOpen:
        this.openSocket(frame);
        return;
      case PREVIEW_FRAME_TYPES.socketMessage:
        this.relaySocketMessage(frame);
        return;
      case PREVIEW_FRAME_TYPES.socketClose:
        this.closeSocket(frame);
        return;
      default:
        this.refuse('Unexpected frame', 400);
    }
  }

  private async resolveTarget(frame: PreviewFrame): Promise<void> {
    const named = parsePreviewPayload(previewTargetFrameSchema, frame);
    if (named === null || this.target !== undefined || this.resolving) {
      this.refuse('Invalid preview target', 400);
      return;
    }
    if (this.connection.isRelayed() === true) {
      this.refuse(RELAY_MESSAGE, 403);
      return;
    }
    this.resolving = true;
    const resolved = await this.dependencies.targets.resolve(named.project, named.task);
    this.resolving = false;
    if (!resolved.ok) {
      this.refuse(resolved.error, 404);
      return;
    }
    const served: ServedTarget = { folder: resolved.target.folder, mode: named.mode, service: named.service };
    if (this.servedFrom(served) === undefined) {
      this.refuse('The preview is not running', 503);
      return;
    }
    this.target = served;
    this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.ready, 0));
  }

  /** The port of a dev web service or the directory of a bundled one, while it runs. */
  private servedFrom({ folder, mode, service }: ServedTarget): number | string | undefined {
    return mode === 'dev' ? this.dependencies.runs.servicePort(folder, service) : this.dependencies.runs.bundleDirectory(folder, service);
  }

  private receiveHead(frame: PreviewFrame): void {
    const head = parsePreviewPayload(previewRequestFrameSchema, frame);
    if (head === null || this.pending.has(frame.requestId) || this.active.has(frame.requestId)) {
      this.fail(frame.requestId, 'Invalid request', 400);
      return;
    }
    if (this.pending.size + this.active.size >= MAX_CONCURRENT_REQUESTS) {
      this.fail(frame.requestId, 'Too many requests at once', 429);
      return;
    }
    this.pending.set(frame.requestId, { head, chunks: [], size: 0 });
  }

  private receiveBody(frame: PreviewFrame): void {
    const request = this.pending.get(frame.requestId);
    this.acks.consumed(frame.payload.length);
    if (request === undefined) {
      return;
    }
    request.size += frame.payload.length;
    if (request.size > MAX_REQUEST_BODY_BYTES) {
      this.pending.delete(frame.requestId);
      this.fail(frame.requestId, 'The request body is too large', 413);
      return;
    }
    request.chunks.push(frame.payload.slice());
  }

  private finishRequest(requestId: number): void {
    const request = this.pending.get(requestId);
    if (request === undefined) {
      return;
    }
    this.pending.delete(requestId);
    this.acks.flush();
    const controller = new AbortController();
    this.active.set(requestId, controller);
    void this.serve(requestId, request, controller).finally(() => this.active.delete(requestId));
  }

  private cancel(requestId: number): void {
    this.pending.delete(requestId);
    this.active.get(requestId)?.abort();
    this.sockets.get(requestId)?.close(1000, 'cancelled');
  }

  private async serve(requestId: number, { head, chunks }: PendingRequest, controller: AbortController): Promise<void> {
    try {
      if (this.connection.isRelayed() === true) {
        this.refuse(RELAY_MESSAGE, 403);
        return;
      }
      if (!isSafeRequestPath(head.path)) {
        this.fail(requestId, 'Invalid request path', 400);
        return;
      }
      const target = this.target!;
      this.dependencies.runs.touch(target.folder, target.mode);
      if (head.path === PREVIEW_PROBE_PATH) {
        await this.respond(requestId, { status: 200, statusText: 'OK', headers: [['content-type', 'application/octet-stream']], encoding: 'identity' }, new Uint8Array(PREVIEW_PROBE_BYTES), controller);
        return;
      }
      if (head.path === PREVIEW_PAGE_SCRIPT_PATH) {
        await this.respond(requestId, { status: 200, statusText: 'OK', headers: [['content-type', 'text/javascript; charset=utf-8'], ['cache-control', 'no-cache']], encoding: 'identity' }, new TextEncoder().encode(PREVIEW_PAGE_SCRIPT), controller);
        return;
      }
      const served = this.servedFrom(target);
      if (served === undefined) {
        this.fail(requestId, 'The preview is not running', 503);
      } else if (target.mode === 'bundled') {
        await this.serveBundle(requestId, head, served as string, controller);
      } else {
        await this.serveDev(requestId, head, served as number, joinBytes(chunks), controller);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        this.fail(requestId, error instanceof Error ? error.message : String(error), 502);
      }
    }
  }

  private async serveBundle(requestId: number, head: PreviewRequestFrame, directory: string, controller: AbortController): Promise<void> {
    if (head.method !== 'GET' && head.method !== 'HEAD') {
      this.fail(requestId, 'A bundled preview serves files only', 405);
      return;
    }
    const { bundles } = this.dependencies;
    // A page the build has no file for is a route of the app, which its entry page draws, as a static host of apps does.
    const isPage = isDocumentRequest(head.method, headerValue(head.headers, 'sec-fetch-dest'), headerValue(head.headers, 'accept'));
    const file = await bundles.read(directory, head.path) ?? (isPage ? await bundles.read(directory, '/') : null);
    if (file === null) {
      await this.respond(requestId, { status: 404, statusText: 'Not Found', headers: [['content-type', 'text/plain; charset=utf-8']], encoding: 'identity' }, new TextEncoder().encode('Not found'), controller);
      return;
    }
    const headers: [string, string][] = [['content-type', file.contentType], ['etag', file.etag], ['cache-control', 'no-cache']];
    if (headerValue(head.headers, 'if-none-match') === file.etag) {
      await this.respond(requestId, { status: 304, statusText: 'Not Modified', headers, encoding: 'identity' }, new Uint8Array(), controller);
      return;
    }
    const bytes = takesPageScript(pageRequest(head, 200, file.contentType)) ? insertPageScript(Buffer.from(file.bytes), true)! : file.bytes;
    const compress = isCompressible(file.contentType) && bytes.length >= MIN_COMPRESSED_BYTES;
    const body = head.method === 'HEAD' ? new Uint8Array() : compress ? await gzipBytes(bytes) : bytes;
    await this.respond(requestId, { status: 200, statusText: 'OK', headers, encoding: compress && head.method !== 'HEAD' ? 'gzip' : 'identity' }, body, controller);
  }

  private async serveDev(requestId: number, head: PreviewRequestFrame, port: number, body: Uint8Array, controller: AbortController): Promise<void> {
    let response;
    try {
      response = await this.dependencies.upstream.fetch({
        port,
        method: head.method,
        path: head.path,
        headers: upstreamRequestHeaders(head.headers, port, body.length),
        body,
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted || !isDocumentRequest(head.method, headerValue(head.headers, 'sec-fetch-dest'), headerValue(head.headers, 'accept'))) {
        throw error;
      }
      await this.respond(requestId, { status: RESTARTING_PAGE_STATUS, statusText: 'Service Unavailable', headers: [['content-type', 'text/html; charset=utf-8'], ['cache-control', 'no-store']], encoding: 'identity' }, new TextEncoder().encode(RESTARTING_PAGE_HTML), controller);
      return;
    }
    const contentType = headerValue(response.headers, 'content-type');
    const compress = isCompressible(contentType) && response.status !== 204 && response.status !== 304 && head.method !== 'HEAD';
    const inject = takesPageScript({ ...pageRequest(head, response.status, contentType), contentEncoding: headerValue(response.headers, 'content-encoding') });
    const headers = downstreamResponseHeaders(response.headers, port).filter(([name]) => !inject || name.toLowerCase() !== 'accept-ranges');
    await this.respond(
      requestId,
      { status: response.status, statusText: response.statusText, headers, encoding: compress ? 'gzip' : 'identity' },
      encodedBody(response.body, inject, compress),
      controller,
    );
  }

  private async respond(requestId: number, head: PreviewResponseFrame, body: ResponseBody, controller: AbortController): Promise<void> {
    this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.response, requestId, head));
    for await (const chunk of body instanceof Uint8Array ? [body] : body) {
      for (let offset = 0; offset < chunk.length; offset += PREVIEW_CHUNK_BYTES) {
        const slice = chunk.subarray(offset, offset + PREVIEW_CHUNK_BYTES);
        await this.window.reserve(slice.length);
        if (this.closed || controller.signal.aborted) {
          return;
        }
        this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.responseBody, requestId, slice));
      }
    }
    if (!this.closed && !controller.signal.aborted) {
      this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.responseEnd, requestId));
    }
  }

  private openSocket(frame: PreviewFrame): void {
    const open = parsePreviewPayload(previewSocketOpenFrameSchema, frame);
    const target = this.target!;
    const port = target.mode === 'dev' ? this.dependencies.runs.servicePort(target.folder, target.service) : undefined;
    if (open === null || !isSafeRequestPath(open.path) || port === undefined || this.sockets.has(frame.requestId) || this.sockets.size >= MAX_SOCKETS) {
      this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.socketClose, frame.requestId, { code: 1008, reason: 'refused' }));
      return;
    }
    const socket = this.dependencies.upstream.openSocket(port, open.path, open.protocols);
    this.sockets.set(frame.requestId, socket);
    socket.onOpen(() => this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.socketOpened, frame.requestId)));
    socket.onMessage((data, binary) => {
      if (data.length > MAX_SOCKET_MESSAGE_BYTES) {
        socket.close(CLOSE_TOO_BIG, 'message too big');
        return;
      }
      void this.sendSocketMessage(frame.requestId, data, binary);
    });
    socket.onClose((code, reason) => {
      this.sockets.delete(frame.requestId);
      if (!this.closed) {
        this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.socketClose, frame.requestId, { code, reason: reason.slice(0, 120) }));
      }
    });
  }

  private async sendSocketMessage(requestId: number, data: Uint8Array, binary: boolean): Promise<void> {
    await this.window.reserve(data.length + 1);
    if (!this.closed && this.sockets.has(requestId)) {
      const payload = new Uint8Array(data.length + 1);
      payload[0] = binary ? 1 : 0;
      payload.set(data, 1);
      this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.socketMessage, requestId, payload));
    }
  }

  private relaySocketMessage(frame: PreviewFrame): void {
    this.acks.consumed(frame.payload.length);
    if (frame.payload.length >= 1 && frame.payload.length <= MAX_SOCKET_MESSAGE_BYTES) {
      this.sockets.get(frame.requestId)?.send(frame.payload.slice(1), frame.payload[0] === 1);
    }
  }

  private closeSocket(frame: PreviewFrame): void {
    const close = parsePreviewPayload(previewSocketCloseFrameSchema, frame);
    this.sockets.get(frame.requestId)?.close(close?.code ?? 1000, close?.reason ?? '');
  }

  private fail(requestId: number, message: string, status: number): void {
    const error: PreviewErrorFrame = { message, status };
    this.connection.sendFrame(encodePreviewFrame(PREVIEW_FRAME_TYPES.error, requestId, error));
  }

  /** Tells the browser why and closes the connection. */
  private refuse(message: string, status: number): void {
    this.fail(0, message, status);
    this.end();
    this.connection.close();
  }

  private end(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.window.open();
    this.active.forEach(controller => controller.abort());
    this.sockets.forEach(socket => socket.close(1001, 'preview closed'));
    this.pending.clear();
  }
}

function pageRequest(head: PreviewRequestFrame, status: number, contentType: string | undefined) {
  return { method: head.method, secFetchDest: headerValue(head.headers, 'sec-fetch-dest'), accept: headerValue(head.headers, 'accept'), status, contentType };
}

/** The dev server's body with the page script, gzipped, or both; a stream that fails ends the whole chain. */
function encodedBody(body: AsyncIterable<Uint8Array>, inject: boolean, compress: boolean): AsyncIterable<Uint8Array> {
  const stages = [...(inject ? [new PreviewPageScriptTransform()] : []), ...(compress ? [createGzip()] : [])];
  return stages.reduce<AsyncIterable<Uint8Array>>((source, stage) => pipeline(Readable.from(source), stage, () => undefined), body);
}

function joinBytes(chunks: readonly Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return joined;
}
