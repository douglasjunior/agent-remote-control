import { PREVIEW_PAGE_SCRIPT_PATH, PREVIEW_TICKET_QUERY_PARAM, withoutQueryParam } from '@agent-remote-control/protocol/preview';
import { Injectable } from '@nestjs/common';
import { createServer, request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { connect, type Socket } from 'node:net';
import { type Duplex, pipeline } from 'node:stream';

import { PREVIEW_HOST } from '../ports/preview-network.port.js';
import type { IPreviewProxy, IPreviewProxyPort, PreviewProxyStartOptions } from '../ports/preview-proxy.port.js';
import { PreviewPageScriptTransform } from '../services/preview-page-script-transform.js';
import { PREVIEW_SESSION_COOKIE_PREFIX, PreviewProxyAccess } from '../services/preview-proxy-access.js';
import { PREVIEW_PAGE_SCRIPT, takesPageScript } from '../utils/preview-page-script.util.js';
import { isDocumentRequest, RESTARTING_PAGE_HTML, RESTARTING_PAGE_STATUS } from '../utils/preview-restarting-page.util.js';


type ProxyContext = {
  readonly options: PreviewProxyStartOptions;
  readonly access: PreviewProxyAccess;
  readonly sockets: Set<Duplex>;
};

@Injectable()
export class NodePreviewProxyAdapter implements IPreviewProxyPort {
  async start(options: PreviewProxyStartOptions): Promise<IPreviewProxy> {
    const server = createServer();
    await this.listen(server, options);
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    const context: ProxyContext = { options, access: new PreviewProxyAccess(port, options.sessionTtlMs), sockets: new Set() };
    server.on('request', (request, response) => this.handleRequest(request, response, context));
    server.on('upgrade', (request, socket, head) => this.handleUpgrade(request, socket, head, context));

    return {
      port,
      issueTicket: host => context.access.issueTicket(host),
      close: () => closeServer(server, context),
    };
  }

  private async listen(server: Server, { host, preferredPort }: PreviewProxyStartOptions): Promise<void> {
    if (preferredPort !== undefined && preferredPort > 0) {
      try {
        await bindServer(server, preferredPort, host);
        return;
      } catch {
        // Preferred port is taken or unavailable; fall back to any free port.
      }
    }
    await bindServer(server, 0, host);
  }

  private handleRequest(request: IncomingMessage, response: ServerResponse, { options, access }: ProxyContext): void {
    const address = request.url ?? '/';
    const queryStart = address.indexOf('?');
    const ticket = queryStart === -1 ? null : new URLSearchParams(address.slice(queryStart)).get(PREVIEW_TICKET_QUERY_PARAM);
    if (ticket !== null) {
      const grant = access.redeem(ticket, request.headers.host, headerText(request.headers['sec-fetch-site']));
      if (grant === undefined) {
        sendPlain(response, 401, 'Unauthorized');
        return;
      }
      options.onActivity();
      response.writeHead(302, {
        Location: sameOriginPath(withoutQueryParam(address, PREVIEW_TICKET_QUERY_PARAM)),
        'Set-Cookie': grant.setCookie,
        'Cache-Control': 'no-store',
      });
      response.end();
      return;
    }

    const session = access.authenticate(request.headers.cookie, request.headers.host);
    if (session === undefined) {
      sendPlain(response, 401, 'Unauthorized');
      return;
    }

    options.onActivity();
    if (address === PREVIEW_PAGE_SCRIPT_PATH) {
      response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'Set-Cookie': session.setCookie });
      response.end(PREVIEW_PAGE_SCRIPT);
      return;
    }
    this.forward(request, response, options.targetPort, session.setCookie);
  }

  /** The upstream request lives as long as the answer to the client: a client that leaves aborts it. */
  private forward(request: IncomingMessage, response: ServerResponse, targetPort: number, setCookie: string): void {
    const exchange = new AbortController();
    response.once('close', () => exchange.abort());
    const method = request.method ?? 'GET';
    const secFetchDest = headerText(request.headers['sec-fetch-dest']);
    const accept = headerText(request.headers.accept);
    const isDocument = isDocumentRequest(method, secFetchDest, accept);
    const forwarded = forwardHeaders(request.headers, targetPort);
    if (isDocument) {
      forwarded['accept-encoding'] = 'identity';
      // The dev server's validators ignore the script tag: a 304 would show a copy cached without it.
      delete forwarded['if-none-match'];
      delete forwarded['if-modified-since'];
    }
    const upstream = httpRequest(
      {
        host: PREVIEW_HOST,
        port: targetPort,
        path: request.url ?? '/',
        method: request.method,
        headers: forwarded,
        signal: exchange.signal,
      },
      (upstreamResponse) => {
        const headers: Record<string, string | string[] | undefined> = { ...upstreamResponse.headers };
        if (typeof headers.location === 'string') {
          headers.location = rewriteLocation(headers.location, targetPort);
        }
        headers['set-cookie'] = [...upstreamResponse.headers['set-cookie'] ?? [], setCookie];
        const status = upstreamResponse.statusCode ?? 502;
        const inject = takesPageScript({
          method,
          secFetchDest,
          accept,
          status,
          contentType: upstreamResponse.headers['content-type'],
          contentEncoding: upstreamResponse.headers['content-encoding'],
        });
        if (inject) {
          delete headers['content-length'];
          delete headers['accept-ranges'];
        }
        response.writeHead(status, headers);
        if (inject) {
          pipeline(upstreamResponse, new PreviewPageScriptTransform(), response, ignoreError);
        } else {
          pipeline(upstreamResponse, response, ignoreError);
        }
      },
    );

    upstream.on('error', () => {
      if (exchange.signal.aborted) {
        return;
      }
      if (response.headersSent) {
        response.destroy();
        return;
      }
      if (isDocument) {
        response.writeHead(RESTARTING_PAGE_STATUS, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(RESTARTING_PAGE_HTML);
        return;
      }
      sendPlain(response, 502, 'Bad Gateway');
    });
    pipeline(request, upstream, ignoreError);
  }

  private handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer, { options, access, sockets }: ProxyContext): void {
    if (access.authenticate(request.headers.cookie, request.headers.host) === undefined) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    options.onActivity();
    const upstream = connect({ host: PREVIEW_HOST, port: options.targetPort });
    trackSocket(socket, sockets);
    trackSocket(upstream, sockets);

    upstream.write(buildUpgradeHead(request, options.targetPort));
    upstream.write(head);
    pipeline(socket, upstream, ignoreError);
    pipeline(upstream, socket, ignoreError);
  }
}

function bindServer(server: Server, port: number, host: string): Promise<void> {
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
    server.listen(port, host);
  });
}

function closeServer(server: Server, { access, sockets }: ProxyContext): Promise<void> {
  access.close();
  for (const socket of sockets) {
    socket.destroy();
  }
  sockets.clear();
  return new Promise((resolve) => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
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

function stripSessionCookie(cookieHeader: string): string | undefined {
  const kept = cookieHeader
    .split(';')
    .map(part => part.trim())
    .filter((part) => {
      const separator = part.indexOf('=');
      return separator === -1 || !part.slice(0, separator).trim().startsWith(PREVIEW_SESSION_COOKIE_PREFIX);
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

/**
 * A redirect target that stays on this origin: it starts with a single `/`. A browser reads `//host` and `/\host` as
 * another host, and drops tabs and line breaks before reading.
 */
function sameOriginPath(address: string): string {
  return `/${address.replace(/[\t\n\r]/g, '').replace(/^[/\\]+/, '')}`;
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
