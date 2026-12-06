/**
 * Whether two addresses are cross-site: they differ in scheme or host (ports are not part of a site). A host stands in for its
 * registrable domain, so two subdomains of one domain count as cross-site, the safe side for the one caller that frames a
 * server's proxy and picks its cookie from the answer.
 */
export function isCrossSite(address: string, other: string): boolean {
  const left = new URL(address);
  const right = new URL(other);
  return left.protocol !== right.protocol || left.hostname !== right.hostname;
}
