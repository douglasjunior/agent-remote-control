import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';

import type { Preferences } from '../preferences.js';

import { SERVER_LOOPBACK } from './server-launch.js';


/** Binds `port` on `host` (0 for any free one) and lets it go, resolving with the port it bound; rejects when it cannot. */
export type PortProbe = (host: string, port: number) => Promise<number>;

export const probePort: PortProbe = (host, port) => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.once('error', reject);
  probe.listen(port, host, () => {
    const { port: bound } = probe.address() as AddressInfo;
    probe.close(() => resolve(bound));
  });
});

/**
 * The port the server listens on, probed on the loopback address the renderer reaches before each start. The window's
 * address reaches the renderer through the preload script, so any port works for the window; the app keeps the one it
 * used last (`serverPort` of the preferences), so the links other devices of the network open survive restarts.
 */
export class PortPicker {
  private port?: number;

  constructor(private readonly probe: PortProbe, private readonly preferences: Pick<Preferences, 'get' | 'update'>) {}

  /** The port picked last, which the next start of the server uses. */
  get current(): number {
    if (this.port === undefined) {
      throw new Error('No port was picked.');
    }
    return this.port;
  }

  /** The port used last time, or a free one when there is none or something else holds it now. */
  async pick(): Promise<number> {
    const last = this.preferences.get().serverPort;
    const port = last !== undefined && await this.isFree(last) ? last : await this.probe(SERVER_LOOPBACK, 0);
    return this.use(port);
  }

  /**
   * A free port the system chooses. A port free on loopback can be taken on another address the server listens on
   * (Settings › Network opens it to the network), which only the server's failure to listen reveals.
   */
  async pickNew(): Promise<number> {
    return this.use(await this.probe(SERVER_LOOPBACK, 0));
  }

  /** Any failure to bind it, not only `EADDRINUSE`, leaves the port unusable for the server. */
  private isFree(port: number): Promise<boolean> {
    return this.probe(SERVER_LOOPBACK, port).then(() => true, () => false);
  }

  private use(port: number): number {
    this.port = port;
    if (this.preferences.get().serverPort !== port) {
      this.preferences.update({ serverPort: port });
    }
    return port;
  }
}
