import { Injectable } from '@nestjs/common';
import { request as httpRequest } from 'node:http';
import { WebSocket } from 'ws';

import { PREVIEW_HOST } from '../ports/preview-network.port.js';
import type {
  IPreviewUpstreamPort,
  IPreviewUpstreamSocket,
  PreviewUpstreamRequest,
  PreviewUpstreamResponse,
} from '../ports/preview-upstream.port.js';


const ABNORMAL_CLOSE = 1006;
/** A WebSocket close code that may go on the wire; the reserved ones (1005, 1006, 1015) may not. */
const SENDABLE_CLOSE_CODE = /^(1000|100[1-3]|100[7-9]|101[0-4]|3\d{3}|4\d{3})$/;

class WsUpstreamSocket implements IPreviewUpstreamSocket {
  private closed = false;

  constructor(private readonly socket: WebSocket) {}

  send(data: Uint8Array, binary: boolean): void {
    this.socket.send(binary ? data : Buffer.from(data).toString('utf8'), { binary });
  }

  close(code: number, reason: string): void {
    this.socket.close(SENDABLE_CLOSE_CODE.test(String(code)) ? code : 1000, reason);
  }

  onOpen(listener: () => void): void {
    this.socket.on('open', listener);
  }

  onMessage(listener: (data: Uint8Array, binary: boolean) => void): void {
    this.socket.on('message', (data, binary) => {
      const bytes = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
      listener(new Uint8Array(bytes), binary);
    });
  }

  onClose(listener: (code: number, reason: string) => void): void {
    const end = (code: number, reason: string) => {
      if (!this.closed) {
        this.closed = true;
        listener(code, reason);
      }
    };
    this.socket.on('close', (code, reason) => end(code, reason.toString('utf8')));
    this.socket.on('error', () => end(ABNORMAL_CLOSE, ''));
  }
}

@Injectable()
export class NodePreviewUpstreamAdapter implements IPreviewUpstreamPort {
  fetch({ port, method, path, headers, body, signal }: PreviewUpstreamRequest): Promise<PreviewUpstreamResponse> {
    return new Promise((resolve, reject) => {
      const outgoing = httpRequest(
        { host: PREVIEW_HOST, port, method, path, headers: Object.fromEntries(headers), signal },
        (response) => {
          resolve({
            status: response.statusCode ?? 502,
            statusText: response.statusMessage ?? '',
            headers: pairs(response.rawHeaders),
            body: response,
          });
        },
      );
      outgoing.once('error', reject);
      outgoing.end(Buffer.from(body));
    });
  }

  openSocket(port: number, path: string, protocols: readonly string[]): IPreviewUpstreamSocket {
    const socket = new WebSocket(`ws://${PREVIEW_HOST}:${port}${path}`, [...protocols], { headers: { origin: `http://${PREVIEW_HOST}:${port}` } });
    return new WsUpstreamSocket(socket);
  }
}

function pairs(raw: readonly string[]): [string, string][] {
  const result: [string, string][] = [];
  for (let index = 0; index + 1 < raw.length; index += 2) {
    result.push([raw[index], raw[index + 1]]);
  }
  return result;
}
