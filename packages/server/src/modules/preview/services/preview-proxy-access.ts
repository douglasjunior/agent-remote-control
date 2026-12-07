import { randomBytes } from 'node:crypto';

import { CappedExpiringStore } from './capped-expiring-store.js';


/** Cookies ignore ports, so each proxy names its cookie after its own port to keep two previews of one host apart. */
export const PREVIEW_SESSION_COOKIE_PREFIX = '__arc_preview_';

const TICKET_TTL_MS = 60_000;
const MAX_PENDING_TICKETS = 64;
const MAX_SESSIONS = 32;

type SameSite = 'None' | 'Lax';

/** What the proxy sends back to a browser it let in, to be set as a cookie. */
export type PreviewSessionGrant = { readonly setCookie: string };

/**
 * Who may use one preview proxy: browsers that redeemed a single-use ticket for a session cookie. A ticket and a session
 * are bound to the hostname they were issued for, and a request is served only when its `Host` header is that hostname
 * and the proxy's own port, which keeps DNS rebinding out.
 */
export class PreviewProxyAccess {
  private readonly tickets: CappedExpiringStore<{ readonly host: string }>;
  private readonly sessions: CappedExpiringStore<{ readonly host: string; readonly sameSite: SameSite }>;
  private readonly cookieName: string;

  constructor(
    private readonly port: number,
    private readonly sessionTtlMs: number,
    now?: () => number,
  ) {
    this.tickets = new CappedExpiringStore(MAX_PENDING_TICKETS, now);
    this.sessions = new CappedExpiringStore(MAX_SESSIONS, now);
    this.cookieName = `${PREVIEW_SESSION_COOKIE_PREFIX}${port}`;
  }

  /** A single-use ticket that opens the proxy for requests addressed to `host`. */
  issueTicket(host: string): string {
    const ticket = newToken();
    this.tickets.add(ticket, { host: host.toLowerCase() }, TICKET_TTL_MS);
    return ticket;
  }

  /**
   * Exchanges `ticket` for a session; the ticket is spent whatever the outcome. `fetchSite` is the `Sec-Fetch-Site` of
   * the request, which decides the cookie's `SameSite`: a cross-site framing page (the desktop app's `app://arc`) needs
   * `None`, which a cross-site request sends only for a `Secure` cookie; every other case, a same-site or same-origin
   * page, a top-level navigation or a browser that sends no header, takes `Lax`. A `None` cookie is also `Partitioned`:
   * it is keyed to the top-level site that frames the proxy, so no other site's request to the proxy carries it.
   */
  redeem(ticket: string, hostHeader: string | undefined, fetchSite: string | undefined): PreviewSessionGrant | undefined {
    const issued = this.tickets.take(ticket);
    if (issued === undefined || !this.isAddressedTo(hostHeader, issued.host)) {
      return undefined;
    }
    const sameSite: SameSite = fetchSite === 'cross-site' ? 'None' : 'Lax';
    const cookie = newToken();
    this.sessions.add(cookie, { host: issued.host, sameSite }, this.sessionTtlMs);
    return { setCookie: this.format(cookie, sameSite) };
  }

  /** The session of a request that holds a live cookie of this proxy for the hostname it addresses, which slides on use. */
  authenticate(cookieHeader: string | undefined, hostHeader: string | undefined): PreviewSessionGrant | undefined {
    const cookie = readCookie(cookieHeader, this.cookieName);
    const session = cookie === undefined ? undefined : this.sessions.get(cookie);
    if (cookie === undefined || session === undefined || !this.isAddressedTo(hostHeader, session.host)) {
      return undefined;
    }
    this.sessions.renew(cookie, this.sessionTtlMs);
    return { setCookie: this.format(cookie, session.sameSite) };
  }

  /** Forgets every ticket and session. */
  close(): void {
    this.tickets.clear();
    this.sessions.clear();
  }

  private isAddressedTo(hostHeader: string | undefined, host: string): boolean {
    return hostHeader?.toLowerCase() === `${host}:${this.port}`;
  }

  private format(cookie: string, sameSite: SameSite): string {
    const maxAge = Math.ceil(this.sessionTtlMs / 1000);
    const attributes = sameSite === 'None' ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax';
    return `${this.cookieName}=${cookie}; Max-Age=${maxAge}; HttpOnly; Path=/; ${attributes}`;
  }
}

function newToken(): string {
  return randomBytes(24).toString('base64url');
}

function readCookie(cookieHeader: string | undefined, cookieName: string): string | undefined {
  for (const part of cookieHeader?.split(';') ?? []) {
    const separator = part.indexOf('=');
    if (separator !== -1 && part.slice(0, separator).trim() === cookieName) {
      return part.slice(separator + 1).trim();
    }
  }
  return undefined;
}
