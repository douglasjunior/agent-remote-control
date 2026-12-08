import { z } from 'zod';


/**
 * How devices of the local network reach the server. Every link carries the access token, so the server tells them
 * only to a page on its own machine and answers `withheld` to any other.
 */
export const lanAccessSchema = z.discriminatedUnion('state', [
  /** The server listens on its own machine only (`HOST` 127.0.0.1). */
  z.object({ state: z.literal('loopback') }),
  /** The server listens on every interface: one link per IPv4 address of the machine, none when it has no address besides loopback. */
  z.object({ state: z.literal('network'), links: z.array(z.string()).readonly() }),
  z.object({ state: z.literal('withheld') }),
]);
export type LanAccess = z.infer<typeof lanAccessSchema>;
