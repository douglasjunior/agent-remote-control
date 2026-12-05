import { createServer } from 'node:net';


export const PREFERRED_PORT = 4317;

const SCAN_LIMIT = 200;

export type PortProbe = (port: number, host: string) => Promise<boolean>;

/** Whether `port` can be bound on `host`, the address the server will listen on. */
export const isPortFree: PortProbe = (port, host) => new Promise((resolve) => {
  const probe = createServer();
  probe.once('error', () => resolve(false));
  probe.listen(port, host, () => probe.close(() => resolve(true)));
});

/** Chooses the port the server listens on. The window's origin includes it, so it stays the same between launches. */
export class PortPicker {
  /** `host` is read at every probe, since the person can turn LAN access on or off. */
  constructor(
    private readonly isFree: PortProbe,
    private readonly host: () => string,
  ) {}

  /** The first free port from the preferred one. */
  async first(): Promise<number> {
    return this.freeFrom(PREFERRED_PORT);
  }

  /** A free port other than `busy`, after it. */
  async after(busy: number): Promise<number> {
    return this.freeFrom(busy + 1);
  }

  private async freeFrom(start: number): Promise<number> {
    for (let port = start; port < start + SCAN_LIMIT && port <= 65_535; port++) {
      if (await this.isFree(port, this.host())) {
        return port;
      }
    }
    throw new Error(`No free port from ${start}.`);
  }
}
