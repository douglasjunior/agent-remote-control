import type { IPreviewConnection } from '../../preview/ports/preview-transport.port.js';
import type { IRemoteChannel, IRemotePeer } from '../ports/remote-peer.port.js';


/** A browser's `arc-preview` data channel, which carries binary preview frames as they are. */
export class DataChannelPreviewConnection implements IPreviewConnection {
  constructor(private readonly channel: IRemoteChannel, private readonly peer: IRemotePeer) {}

  sendFrame(frame: Uint8Array): void {
    this.channel.sendBinary(frame);
  }

  onFrame(listener: (frame: Uint8Array) => void): () => void {
    return this.channel.onBinary(listener);
  }

  onClose(listener: () => void): () => void {
    return this.channel.onClose(listener);
  }

  isRelayed(): boolean | undefined {
    return this.peer.isRelayed();
  }

  close(): void {
    this.channel.close();
  }
}
