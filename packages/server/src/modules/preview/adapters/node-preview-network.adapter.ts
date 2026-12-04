import { Injectable } from '@nestjs/common';
import { connect, createServer } from 'node:net';

import { type IPreviewNetworkPort, PREVIEW_HOST } from '../ports/preview-network.port.js';


const PROBE_TIMEOUT_MS = 1_000;

@Injectable()
export class NodePreviewNetworkAdapter implements IPreviewNetworkPort {
  async findFreePort(preferredPort?: number): Promise<number> {
    if (preferredPort !== undefined && preferredPort > 0) {
      try {
        return await this.bindPort(preferredPort);
      } catch {
        // Preferred port is taken or unavailable; fall back to any free port.
      }
    }
    return this.bindPort(0);
  }

  private bindPort(port: number): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = createServer();
      server.once('error', reject);
      server.listen(port, PREVIEW_HOST, () => {
        const address = server.address();
        const bound = typeof address === 'object' && address !== null ? address.port : 0;
        server.close(() => resolve(bound));
      });
    });
  }

  isListening(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const socket = connect({ host: PREVIEW_HOST, port, timeout: PROBE_TIMEOUT_MS });
      socket.once('connect', () => {
        socket.destroy();
        resolve(true);
      });
      socket.once('timeout', () => {
        socket.destroy();
        resolve(false);
      });
      socket.once('error', () => resolve(false));
    });
  }
}
