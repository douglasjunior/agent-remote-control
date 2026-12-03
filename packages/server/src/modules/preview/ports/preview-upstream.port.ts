export type PreviewUpstreamRequest = {
  readonly port: number;
  readonly method: string;
  /** The path and query, which the caller checked starts with a single `/`. */
  readonly path: string;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: Uint8Array;
  readonly signal: AbortSignal;
};

export type PreviewUpstreamResponse = {
  readonly status: number;
  readonly statusText: string;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: AsyncIterable<Uint8Array>;
};

/** A WebSocket to the dev server, which carries its hot reload. */
export interface IPreviewUpstreamSocket {
  send(data: Uint8Array, binary: boolean): void;
  close(code: number, reason: string): void;
  onOpen(listener: () => void): void;
  onMessage(listener: (data: Uint8Array, binary: boolean) => void): void;
  /** Once, when the socket ends for any reason; `code` is 1006 when it never opened. */
  onClose(listener: (code: number, reason: string) => void): void;
}

/** The dev server of a preview, reached on the loopback interface only. */
export interface IPreviewUpstreamPort {
  /** Rejects when the dev server cannot be reached or the request is aborted. */
  fetch(request: PreviewUpstreamRequest): Promise<PreviewUpstreamResponse>;
  openSocket(port: number, path: string, protocols: readonly string[]): IPreviewUpstreamSocket;
}

export const IPreviewUpstreamPort = Symbol('IPreviewUpstreamPort');
