import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';


/** Finds a port nothing holds on `host`, the address the server will listen on. */
export type FreePortFinder = (host: string) => Promise<number>;

export const findFreePort: FreePortFinder = host => new Promise((resolve, reject) => {
  const probe = createServer();
  probe.once('error', reject);
  probe.listen(0, host, () => {
    const { port } = probe.address() as AddressInfo;
    probe.close(() => resolve(port));
  });
});

/**
 * The port the server listens on. The window's address reaches the renderer through the preload script, so the port
 * may differ at every start: it is picked again before each one.
 */
export class PortPicker {
  private port?: number;

  /** `host` is read at every pick, since the person can turn LAN access on or off. */
  constructor(
    private readonly find: FreePortFinder,
    private readonly host: () => string,
  ) {}

  /** The port picked last, which the next start of the server uses. */
  get current(): number {
    if (this.port === undefined) {
      throw new Error('No port was picked.');
    }
    return this.port;
  }

  async pick(): Promise<number> {
    this.port = await this.find(this.host());
    return this.port;
  }
}
