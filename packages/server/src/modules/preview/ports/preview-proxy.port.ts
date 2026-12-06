export interface IPreviewProxy {
  readonly port: number;
  /**
   * A single-use ticket that opens the proxy for requests addressed to `host` (a hostname, bracketed when IPv6). The session
   * it opens is for a page that is `crossSite` to the proxy or for one of the same site; the caller guarantees that a
   * cross-site page reaches the proxy on a loopback host, the only plain-HTTP origin a browser accepts a `Secure` cookie from.
   */
  issueTicket(host: string, crossSite: boolean): string;
  close(): Promise<void>;
}

export type PreviewProxyStartOptions = {
  readonly targetPort: number;
  readonly preferredPort?: number;
  /** How long an authenticated browser stays authenticated after its last request. */
  readonly sessionTtlMs: number;
  readonly onActivity: () => void;
};

export interface IPreviewProxyPort {
  start(options: PreviewProxyStartOptions): Promise<IPreviewProxy>;
}

export const IPreviewProxyPort = Symbol('IPreviewProxyPort');
