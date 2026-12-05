/** A browser's preview connection to this host, carrying binary preview frames. */
export interface IPreviewConnection {
  sendFrame(frame: Uint8Array): void;
  onFrame(listener: (frame: Uint8Array) => void): () => void;
  onClose(listener: () => void): () => void;
  /** Whether a TURN relay carries the connection; `undefined` while the host cannot tell. */
  isRelayed(): boolean | undefined;
  /** Closes after the frames already sent leave. */
  close(): void;
}

/** Where preview connections come from: the browsers that opened an `arc-preview` data channel. */
export interface IPreviewTransportPort {
  onConnection(listener: (connection: IPreviewConnection) => void): () => void;
}

export const IPreviewTransportPort = Symbol('IPreviewTransportPort');
