import type { ServerEvent } from '@agent-remote-control/protocol/server-event';


export interface IClientConnection {
  readonly id: string;
  /** The page's origin when `WEB_ALLOWED_ORIGINS` let it in from another origin than the server's. */
  readonly crossOrigin?: string;
  /** The WebSocket peer is another device of the network, which a server listening on loopback only would cut off. */
  readonly fromNetwork?: boolean;
  /** The browser reaches the server over remote access, which a change of its settings would cut off at once. */
  readonly viaRemote?: boolean;
  send(event: ServerEvent): void;
  /** Delivers each message as parsed JSON, or as the raw value when it is not JSON. */
  onMessage(listener: (data: unknown) => void): () => void;
  onClose(listener: () => void): () => void;
  close(code?: number, reason?: string): void;
}

export interface IClientTransportPort {
  onConnection(listener: (connection: IClientConnection) => void): () => void;
}

export const IClientTransportPort = Symbol('IClientTransportPort');
