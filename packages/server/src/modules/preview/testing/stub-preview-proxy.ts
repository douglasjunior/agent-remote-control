import type { IPreviewProxy, IPreviewProxyPort, PreviewProxyStartOptions } from '../ports/preview-proxy.port.js';


export class StubPreviewProxy implements IPreviewProxy {
  tickets: string[] = [];
  hosts: string[] = [];
  crossSites: boolean[] = [];
  closed = false;
  private counter = 0;

  constructor(readonly port: number, readonly options: PreviewProxyStartOptions) {}

  issueTicket(host: string, crossSite: boolean): string {
    this.hosts.push(host);
    this.crossSites.push(crossSite);
    this.counter += 1;
    const ticket = `ticket-${this.port}-${this.counter}`;
    this.tickets.push(ticket);
    return ticket;
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

export class StubPreviewProxyPort implements IPreviewProxyPort {
  started: StubPreviewProxy[] = [];
  nextError: Error | null = null;
  private nextPort = 6200;

  async start(options: PreviewProxyStartOptions): Promise<IPreviewProxy> {
    if (this.nextError) {
      const error = this.nextError;
      this.nextError = null;
      throw error;
    }
    const port = options.preferredPort ?? this.nextPort++;
    const proxy = new StubPreviewProxy(port, options);
    this.started.push(proxy);
    return proxy;
  }
}
