const LOOPBACK_HOSTNAMES: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * Whether a hostname names the machine itself: `127.0.0.1`, `localhost` or the IPv6 loopback, bracketed (as a URL's
 * `hostname` and a `Host` header write it) or not (as `HOST` does). The case is ignored.
 */
export function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname.toLowerCase());
}
