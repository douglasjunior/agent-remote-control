const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Whether the page was opened from the machine that runs the server. A preview listens on that machine's loopback
 * interface, so only such a page can reach it.
 */
export function isLocalPage(hostname: string = window.location.hostname): boolean {
  return LOCAL_HOSTNAMES.has(hostname);
}
