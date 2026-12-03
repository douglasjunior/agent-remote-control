import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';


/**
 * `incompatible`: the host speaks another protocol version. `untrusted`: the host presented a certificate other
 * than the one the link pinned. Neither is retried.
 */
export type ConnectionStatus = 'connecting' | 'open' | 'unauthorized' | 'closed' | 'incompatible' | 'untrusted';

/** How the page reaches the server: a WebSocket, a direct WebRTC data channel, or one relayed by a TURN server. */
export type ConnectionTransport = 'websocket' | 'webrtc' | 'turn';

/** What a preview connection reports while it lives. */
export type PreviewChannelHandlers = {
  readonly onOpen: () => void;
  /** One binary preview frame from the host. */
  readonly onFrame: (frame: ArrayBuffer) => void;
  /** `direct`: no direct path to the host could be made, and the preview never uses the relay. */
  readonly onClose: (reason: 'closed' | 'direct' | 'unauthorized' | 'incompatible' | 'untrusted') => void;
  /** What the selected candidate pair says, once the channel opens. */
  readonly onPath: (path: 'relay' | 'direct' | 'unknown') => void;
};

export interface IPreviewChannel {
  send(frame: Uint8Array): void;
  close(): void;
}

export interface IServerConnection {
  /** Known before connecting; a WebRTC connection turns `turn` once it finds out a relay carries it. */
  readonly transport: ConnectionTransport;
  connect(): void;
  disconnect(): void;
  send(command: ClientCommand): void;
  /** Whether an access token is at hand, in storage or in a `#token=` link the page was opened with. */
  hasAccessToken(): boolean;
  setAccessToken(token: string): void;
  onEvent(listener: (event: ServerEvent) => void): () => void;
  onStatus(listener: (status: ConnectionStatus) => void): () => void;
  onTransport(listener: (transport: ConnectionTransport) => void): () => void;
  /** Only a connection that reaches the host over WebRTC can open a preview channel to it. */
  openPreviewChannel?(handlers: PreviewChannelHandlers): IPreviewChannel;
}
