/** How a person reaches the web app of this server, each URL already carrying the access token. */
export type WayIn = {
  /** The port the server listens on. */
  readonly port: number;
  readonly token: string;
  /** The page on this machine. */
  readonly localUrl: string;
  /** The page for devices on the same network; null while the server listens on loopback only or the machine has no LAN address. */
  readonly lanUrl: string | null;
  /** The link of remote access; null while it is off. */
  readonly remoteLink: string | null;
};
