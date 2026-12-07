import { PREVIEW_SESSION_COOKIE_PREFIX, PreviewProxyAccess } from './preview-proxy-access.js';


const PORT = 5201;
const HOST = `arc.local:${PORT}`;
const SESSION_TTL_MS = 120_000;
const cookieValue = (setCookie: string) => /^[^=]+=([^;]+)/.exec(setCookie)![1]!;

describe('PreviewProxyAccess', () => {
  let now: number;
  let access: PreviewProxyAccess;
  const cookieHeader = (setCookie: string) => `${PREVIEW_SESSION_COOKIE_PREFIX}${PORT}=${cookieValue(setCookie)}`;
  const grantSession = (fetchSite?: string) => access.redeem(access.issueTicket('arc.local'), HOST, fetchSite)!;

  beforeEach(() => {
    now = 1_000;
    access = new PreviewProxyAccess(PORT, SESSION_TTL_MS, () => now);
  });

  describe('redeem', () => {
    it('should exchange a ticket once for a session cookie of the proxy, with the lifetime of the session', () => {
      const ticket = access.issueTicket('arc.local');

      const grant = access.redeem(ticket, HOST, undefined);

      expect(grant!.setCookie).toMatch(new RegExp(`^${PREVIEW_SESSION_COOKIE_PREFIX}${PORT}=[\\w-]+; Max-Age=120; HttpOnly; Path=/; SameSite=Lax$`));
      expect(access.redeem(ticket, HOST, undefined)).toBeUndefined();
    });

    it('should refuse a ticket nobody issued, and an expired one', () => {
      const ticket = access.issueTicket('arc.local');
      now += 60_001;

      expect(access.redeem('invented', HOST, undefined)).toBeUndefined();
      expect(access.redeem(ticket, HOST, undefined)).toBeUndefined();
    });

    it('should refuse a request addressed to another hostname or port, and spend the ticket', () => {
      const ticket = access.issueTicket('arc.local');

      expect(access.redeem(ticket, `evil.example:${PORT}`, undefined)).toBeUndefined();
      expect(access.redeem(ticket, HOST, undefined)).toBeUndefined();
      expect(access.redeem(access.issueTicket('arc.local'), 'arc.local:1', undefined)).toBeUndefined();
      expect(access.redeem(access.issueTicket('arc.local'), undefined, undefined)).toBeUndefined();
    });

    it('should match the host case-insensitively', () => {
      expect(access.redeem(access.issueTicket('Arc.Local'), `ARC.local:${PORT}`, undefined)).toBeDefined();
    });

    it.each([
      ['cross-site', 'SameSite=None; Secure; Partitioned'],
      ['same-site', 'SameSite=Lax'],
      ['same-origin', 'SameSite=Lax'],
      ['none', 'SameSite=Lax'],
      [undefined, 'SameSite=Lax'],
    ])('should choose the cookie attributes for Sec-Fetch-Site %s', (fetchSite, attributes) => {
      const grant = grantSession(fetchSite);

      expect(grant.setCookie).toMatch(new RegExp(`; HttpOnly; Path=/; ${attributes}$`));
    });

    it('should keep at most 64 pending tickets, dropping the oldest', () => {
      const first = access.issueTicket('arc.local');
      for (let issued = 1; issued < 64; issued++) {
        access.issueTicket('arc.local');
      }
      const last = access.issueTicket('arc.local');

      expect(access.redeem(first, HOST, undefined)).toBeUndefined();
      expect(access.redeem(last, HOST, undefined)).toBeDefined();
    });
  });

  describe('authenticate', () => {
    it('should let in a request with the cookie it was granted, for the hostname it was granted', () => {
      const { setCookie } = grantSession();

      expect(access.authenticate(cookieHeader(setCookie), HOST)).toBeDefined();
      expect(access.authenticate(cookieHeader(setCookie), `evil.example:${PORT}`)).toBeUndefined();
    });

    it('should re-issue the cookie with the attributes of the session it was granted', () => {
      const { setCookie } = grantSession('cross-site');

      const grant = access.authenticate(`other=1; ${cookieHeader(setCookie)}`, HOST);

      expect(grant!.setCookie).toBe(setCookie);
    });

    it('should refuse a missing cookie, a cookie of another proxy and an unknown value', () => {
      const { setCookie } = grantSession();

      expect(access.authenticate(undefined, HOST)).toBeUndefined();
      expect(access.authenticate('a; b=1', HOST)).toBeUndefined();
      expect(access.authenticate(`${PREVIEW_SESSION_COOKIE_PREFIX}9999=${cookieValue(setCookie)}`, HOST)).toBeUndefined();
      expect(access.authenticate(`${PREVIEW_SESSION_COOKIE_PREFIX}${PORT}=unknown`, HOST)).toBeUndefined();
    });

    it('should slide the session on every request and let it lapse without one', () => {
      const { setCookie } = grantSession();

      now += SESSION_TTL_MS - 1_000;
      expect(access.authenticate(cookieHeader(setCookie), HOST)).toBeDefined();
      now += SESSION_TTL_MS - 1_000;
      expect(access.authenticate(cookieHeader(setCookie), HOST)).toBeDefined();
      now += SESSION_TTL_MS + 1;
      expect(access.authenticate(cookieHeader(setCookie), HOST)).toBeUndefined();
    });

    it('should keep at most 32 sessions, dropping the oldest', () => {
      const first = grantSession();
      for (let granted = 1; granted < 32; granted++) {
        grantSession();
      }
      const last = grantSession();

      expect(access.authenticate(cookieHeader(first.setCookie), HOST)).toBeUndefined();
      expect(access.authenticate(cookieHeader(last.setCookie), HOST)).toBeDefined();
    });
  });

  it('should forget every ticket and session when closed', () => {
    const ticket = access.issueTicket('arc.local');
    const { setCookie } = grantSession();

    access.close();

    expect(access.redeem(ticket, HOST, undefined)).toBeUndefined();
    expect(access.authenticate(cookieHeader(setCookie), HOST)).toBeUndefined();
  });
});
