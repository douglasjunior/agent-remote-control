export interface IPreviewProxy {
  readonly port: number;
  /**
   * A single-use ticket that opens the proxy for requests addressed to `host` (a hostname, bracketed when IPv6). The proxy
   * chooses the session cookie's attributes from the request that redeems the ticket, never from the caller.
   */
  issueTicket(host: string): string;
  close(): Promise<void>;
}

export type PreviewProxyStartOptions = {
  readonly targetPort: number;
  /** The address the proxy listens on, which is where the server itself listens: a proxy is reachable from wherever the server is. */
  readonly host: string;
  readonly preferredPort?: number;
  /** How long an authenticated browser stays authenticated after its last request. */
  readonly sessionTtlMs: number;
  readonly onActivity: () => void;
};

export interface IPreviewProxyPort {
  start(options: PreviewProxyStartOptions): Promise<IPreviewProxy>;
}

export const IPreviewProxyPort = Symbol('IPreviewProxyPort');
