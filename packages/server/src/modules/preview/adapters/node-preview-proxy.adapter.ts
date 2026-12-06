import { isLoopbackHostname } from '@agent-remote-control/protocol/loopback';
import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { createServer, request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { connect, type Socket } from 'node:net';
import { type Duplex, pipeline } from 'node:stream';

import { PREVIEW_HOST } from '../ports/preview-network.port.js';
import type { IPreviewProxy, IPreviewProxyPort, PreviewProxyStartOptions } from '../ports/preview-proxy.port.js';
import { isDocumentRequest, RESTARTING_PAGE_HTML, RESTARTING_PAGE_STATUS } from '../utils/preview-restarting-page.util.js';


const TICKET_QUERY_PARAM = '__arc_ticket';
/** Cookies ignore ports, so each proxy names its cookie after its own port to keep two previews of one host apart. */
const SESSION_COOKIE_PREFIX = '__arc_preview_';
const TICKET_TTL_MS = 60_000;
const MAX_PENDING_TICKETS = 64;
const MAX_SESSIONS = 32;
const CROSS_SITE_UNREACHABLE_TEXT = 'This preview cannot be shown in a page of another site over plain HTTP';

type SameSite = 'None' | 'Lax';

type ProxyState = {
  readonly options: PreviewProxyStartOptions;
  /** Ticket -> the hostname it was issued for and when it expires. */
  readonly tickets: Map<string, { readonly host: string; readonly expiresAt: number }>;
  /** Cookie value -> the hostname and `SameSite` it was granted with, and when it lapses without a request. */
  readonly sessions: Map<string, { readonly host: string; readonly sameSite: SameSite; expiresAt: number }>;
  readonly sockets: Set<Duplex>;
  port: number;
  cookieName: string;
};

@Injectable()
export class NodePreviewProxyAdapter implements IPreviewProxyPort {
  async start(options: PreviewProxyStartOptions): Promise<IPreviewProxy> {
    const state: ProxyState = {
      options,
      tickets: new Map(),
      sessions: new Map(),
      sockets: new Set(),
      port: 0,
      cookieName: SESSION_COOKIE_PREFIX,
    };

    const server = createServer((request, response) => {
      this.handleRequest(request, response, state);
    });
    server.on('upgrade', (request, socket, head) => {
      this.handleUpgrade(request, socket, head, state);
    });

    await this.listen(server, options.preferredPort);
    const address = server.address();
    state.port = typeof address === 'object' && address !== null ? address.port : 0;
    state.cookieName = `${SESSION_COOKIE_PREFIX}${state.port}`;

    return {
      port: state.port,
      issueTicket: host => issueTicket(state, host),
      close: () => closeServer(server, state),
    };
  }

  private async listen(server: Server, preferredPort?: number): Promise<void> {
    if (preferredPort !== undefined && preferredPort > 0) {
      try {
        await bindServer(server, preferredPort);
        return;
      } catch {
        // Preferred port is taken or unavailable; fall back to any free port.
      }
    }
    await bindServer(server, 0);
  }

  private handleRequest(request: IncomingMessage, response: ServerResponse, state: ProxyState): void {
    const { options } = state;
    const parsed = new URL(request.url ?? '/', 'http://localhost');
    const ticket = parsed.searchParams.get(TICKET_QUERY_PARAM);
    if (ticket !== null) {
      const issued = state.tickets.get(ticket);
      state.tickets.delete(ticket);
      if (issued === undefined || Date.now() > issued.expiresAt || !isAddressedTo(request, issued.host, state.port)) {
        sendPlain(response, 401, 'Unauthorized');
        return;
      }
      const sameSite = sameSiteOf(request);
      if (sameSite === 'None' && !isLoopbackHostname(issued.host)) {
        sendPlain(response, 403, CROSS_SITE_UNREACHABLE_TEXT);
        return;
      }
      const cookie = grantSession(state, issued.host, sameSite);
      options.onActivity();
      parsed.searchParams.delete(TICKET_QUERY_PARAM);
      response.writeHead(302, {
        Location: `${parsed.pathname}${parsed.search}`,
        'Set-Cookie': sessionCookie(state, cookie, sameSite),
        'Cache-Control': 'no-store',
      });
      response.end();
      return;
    }

    const session = authenticate(request, state);
    if (session === undefined) {
      sendPlain(response, 401, 'Unauthorized');
      return;
    }

    options.onActivity();
    const upstream = httpRequest(
      {
        host: PREVIEW_HOST,
        port: options.targetPort,
        path: request.url ?? '/',
        method: request.method,
        headers: forwardHeaders(request.headers, options.targetPort),
      },
      (upstreamResponse) => {
        const headers: Record<string, string | string[] | undefined> = { ...upstreamResponse.headers };
        if (typeof headers.location === 'string') {
          headers.location = rewriteLocation(headers.location, options.targetPort);
        }
        headers['set-cookie'] = [...upstreamResponse.headers['set-cookie'] ?? [], sessionCookie(state, session.cookie, session.sameSite)];
        response.writeHead(upstreamResponse.statusCode ?? 502, headers);
        pipeline(upstreamResponse, response, ignoreError);
      },
    );

    upstream.on('error', () => {
      if (isDocumentRequest(request.method ?? 'GET', headerText(request.headers['sec-fetch-dest']), headerText(request.headers.accept))) {
        response.writeHead(RESTARTING_PAGE_STATUS, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(RESTARTING_PAGE_HTML);
        return;
      }
      sendPlain(response, 502, 'Bad Gateway');
    });
    pipeline(request, upstream, ignoreError);
  }

  private handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer, state: ProxyState): void {
    const { options, sockets } = state;
    if (authenticate(request, state) === undefined) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    options.onActivity();
    const upstream = connect({ host: PREVIEW_HOST, port: options.targetPort });
    trackSocket(socket, sockets);
    trackSocket(upstream, sockets);

    upstream.once('connect', () => {
      upstream.write(buildUpgradeHead(request, options.targetPort));
      upstream.write(head);
      pipeline(socket, upstream, ignoreError);
      pipeline(upstream, socket, ignoreError);
    });
    upstream.once('error', () => socket.destroy());
  }
}

function bindServer(server: Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port);
  });
}

function closeServer(server: Server, state: ProxyState): Promise<void> {
  state.tickets.clear();
  state.sessions.clear();
  for (const socket of state.sockets) {
    socket.destroy();
  }
  state.sockets.clear();
  return new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
}

function issueTicket(state: ProxyState, host: string): string {
  const now = Date.now();
  for (const [key, issued] of state.tickets) {
    if (now > issued.expiresAt) {
      state.tickets.delete(key);
    }
  }
  while (state.tickets.size >= MAX_PENDING_TICKETS) {
    state.tickets.delete(state.tickets.keys().next().value!);
  }
  const ticket = randomBytes(24).toString('base64url');
  state.tickets.set(ticket, { host: host.toLowerCase(), expiresAt: now + TICKET_TTL_MS });
  return ticket;
}

function grantSession(state: ProxyState, host: string, sameSite: SameSite): string {
  const now = Date.now();
  for (const [key, session] of state.sessions) {
    if (now > session.expiresAt) {
      state.sessions.delete(key);
    }
  }
  while (state.sessions.size >= MAX_SESSIONS) {
    state.sessions.delete(state.sessions.keys().next().value!);
  }
  const cookie = randomBytes(24).toString('base64url');
  state.sessions.set(cookie, { host, sameSite, expiresAt: now + state.options.sessionTtlMs });
  return cookie;
}

/**
 * The browser tells the proxy how the page that frames it relates to it: the iframe's navigation to the ticket URL carries
 * `Sec-Fetch-Site`. A cross-site framing page (the desktop app's `app://arc`) needs `SameSite=None`, which a cross-site
 * request sends only for a `Secure` cookie; Chromium accepts `Secure` over plain HTTP on a loopback host only. Every other
 * case, a same-site or same-origin page or a browser that sends no header (it omits it for an origin it does not treat as
 * secure), takes `Lax`, which a same-site page sends and which plain HTTP does not put at risk.
 */
function sameSiteOf(request: IncomingMessage): SameSite {
  return headerText(request.headers['sec-fetch-site']) === 'cross-site' ? 'None' : 'Lax';
}

/**
 * A `SameSite=None` cookie is also `Partitioned`: it is keyed to the top-level site that frames the proxy, so it travels
 * only inside that page and no other site's request to the loopback proxy carries it.
 */
function sessionCookie(state: ProxyState, cookie: string, sameSite: SameSite): string {
  const maxAge = Math.ceil(state.options.sessionTtlMs / 1000);
  const attributes = sameSite === 'None' ? 'SameSite=None; Secure; Partitioned' : 'SameSite=Lax';
  return `${state.cookieName}=${cookie}; Max-Age=${maxAge}; HttpOnly; Path=/; ${attributes}`;
}

/** The proxy answers only a request addressed to the hostname its session was granted for, which keeps DNS rebinding out. */
function isAddressedTo(request: IncomingMessage, host: string, port: number): boolean {
  return request.headers.host?.toLowerCase() === `${host}:${port}`;
}

/** The session of a request that holds a live cookie of this proxy for the hostname it addresses; the session slides on use. */
function authenticate(request: IncomingMessage, state: ProxyState): { readonly cookie: string; readonly sameSite: SameSite } | undefined {
  const cookie = readCookie(request.headers.cookie, state.cookieName);
  const session = cookie === undefined ? undefined : state.sessions.get(cookie);
  if (cookie === undefined || session === undefined || Date.now() > session.expiresAt || !isAddressedTo(request, session.host, state.port)) {
    return undefined;
  }
  session.expiresAt = Date.now() + state.options.sessionTtlMs;
  return { cookie, sameSite: session.sameSite };
}

/** `pipeline` destroys both ends of a failed pipe; the error itself has nowhere to go. */
function ignoreError(): undefined {
  return undefined;
}

function sendPlain(response: ServerResponse, status: number, body: string): void {
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  response.end(body);
}

function headerText(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(',') : value;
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

function stripSessionCookie(cookieHeader: string): string | undefined {
  const kept = cookieHeader
    .split(';')
    .map(part => part.trim())
    .filter((part) => {
      const separator = part.indexOf('=');
      return separator === -1 || !part.slice(0, separator).trim().startsWith(SESSION_COOKIE_PREFIX);
    });
  return kept.length > 0 ? kept.join('; ') : undefined;
}

function forwardHeaders(headers: IncomingHttpHeaders, targetPort: number): IncomingHttpHeaders {
  const forwarded: IncomingHttpHeaders = { ...headers, host: `${PREVIEW_HOST}:${targetPort}` };
  if (typeof forwarded.cookie === 'string') {
    const cleaned = stripSessionCookie(forwarded.cookie);
    if (cleaned !== undefined) {
      forwarded.cookie = cleaned;
    } else {
      delete forwarded.cookie;
    }
  }
  return forwarded;
}

function rewriteLocation(location: string, targetPort: number): string {
  for (const origin of [`http://${PREVIEW_HOST}:${targetPort}`, `http://localhost:${targetPort}`]) {
    if (location.startsWith(origin)) {
      return location.slice(origin.length) || '/';
    }
  }
  return location;
}

function buildUpgradeHead(request: IncomingMessage, targetPort: number): string {
  const lines = [`${request.method ?? 'GET'} ${request.url ?? '/'} HTTP/${request.httpVersion}`];
  for (let index = 0; index < request.rawHeaders.length; index += 2) {
    const name = request.rawHeaders[index]!;
    const value = request.rawHeaders[index + 1]!;
    const lower = name.toLowerCase();
    if (lower === 'host') {
      lines.push(`Host: ${PREVIEW_HOST}:${targetPort}`);
    } else if (lower === 'origin') {
      lines.push(`Origin: http://${PREVIEW_HOST}:${targetPort}`);
    } else if (lower === 'cookie') {
      const cleaned = stripSessionCookie(value);
      if (cleaned !== undefined) {
        lines.push(`Cookie: ${cleaned}`);
      }
    } else {
      lines.push(`${name}: ${value}`);
    }
  }
  return `${lines.join('\r\n')}\r\n\r\n`;
}

function trackSocket(socket: Duplex | Socket, sockets: Set<Duplex>): void {
  sockets.add(socket);
  socket.once('close', () => sockets.delete(socket));
}
