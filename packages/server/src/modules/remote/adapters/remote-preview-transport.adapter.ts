import { Injectable } from '@nestjs/common';

import type { IPreviewConnection, IPreviewTransportPort } from '../../preview/ports/preview-transport.port.js';

import { RemoteClientTransportAdapter } from './remote-client-transport.adapter.js';


/** The preview connections of the browsers that reach this host remotely. */
@Injectable()
export class RemotePreviewTransportAdapter implements IPreviewTransportPort {
  constructor(private readonly remote: RemoteClientTransportAdapter) {}

  onConnection(listener: (connection: IPreviewConnection) => void): () => void {
    return this.remote.onPreviewConnection(listener);
  }
}
