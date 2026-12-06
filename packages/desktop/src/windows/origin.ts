/**
 * The origin of an address, `undefined` when it has none. `URL.origin` is `null` for `app://`, a scheme the URL standard
 * does not know, so the origin is the scheme and the host.
 */
export function originOf(address: string): string | undefined {
  if (!URL.canParse(address)) {
    return undefined;
  }
  const { protocol, host } = new URL(address);
  return host === '' ? undefined : `${protocol}//${host}`;
}
