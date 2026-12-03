import type { NextFunction, Request, Response } from 'express';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';


/** Where the pages and scripts of a preview origin live, below the web build. */
const PREVIEW_ASSETS_DIRECTORY = 'preview';
/** Every script and page of the preview origin sits under this path, which its service worker leaves to the network. */
export const PREVIEW_ASSETS_PREFIX = '/__arc/';
const APP_ORIGIN_PLACEHOLDER = '__ARC_APP_ORIGIN__';
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  'sw.js': 'text/javascript; charset=utf-8',
  'relay.js': 'text/javascript; charset=utf-8',
  'boot.js': 'text/javascript; charset=utf-8',
  'shim.js': 'text/javascript; charset=utf-8',
  'relay.html': 'text/html; charset=utf-8',
  'boot.html': 'text/html; charset=utf-8',
};

export type PreviewOriginConfig = {
  /** The domain whose subdomains serve previews, one origin per preview, with its port when it is not the default one. */
  readonly host: string;
  /** The origin of the web app, the only one that may frame a preview and talk to it. */
  readonly appOrigin: string;
};

/** The preview origin settings, or `undefined` when previews are off: both `P2P_PREVIEW_HOST` and `P2P_APP_ORIGIN` are needed. */
export function previewOriginConfig(): PreviewOriginConfig | undefined {
  const host = process.env.P2P_PREVIEW_HOST?.trim().toLowerCase();
  const appOrigin = process.env.P2P_APP_ORIGIN?.trim().replace(/\/+$/, '');
  return host && appOrigin ? { host, appOrigin } : undefined;
}

function hostnameOf(request: Request): string {
  return (request.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
}

/**
 * Answers every request to a subdomain of the preview host and lets the others go on. A preview origin serves only the
 * boot page, the relay page and the scripts of the service worker; everything else a preview shows comes through that
 * service worker from the host's machine, so a request that reaches this server for another path is a navigation the
 * worker does not control yet (answered with the boot page, which installs it) or nothing.
 */
export function previewOriginMiddleware(webDirectory: string | undefined, config: PreviewOriginConfig) {
  const suffix = `.${config.host.replace(/:\d+$/, '')}`;
  const read = (name: string): string | undefined => {
    if (!webDirectory || !(name in CONTENT_TYPES)) {
      return undefined;
    }
    try {
      return readFileSync(join(webDirectory, PREVIEW_ASSETS_DIRECTORY, name), 'utf8').replaceAll(APP_ORIGIN_PLACEHOLDER, config.appOrigin);
    } catch {
      return undefined;
    }
  };

  return (request: Request, response: Response, next: NextFunction): void => {
    if (!hostnameOf(request).endsWith(suffix)) {
      next();
      return;
    }
    response.setHeader('Content-Security-Policy', `frame-ancestors ${config.appOrigin}`);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cache-Control', 'no-cache');
    response.removeHeader('X-Powered-By');
    const isRead = request.method === 'GET' || request.method === 'HEAD';
    const path = request.originalUrl.split('?')[0];
    const name = path.startsWith(PREVIEW_ASSETS_PREFIX) ? path.slice(PREVIEW_ASSETS_PREFIX.length) : undefined;
    const navigation = String(request.headers.accept).includes('text/html');
    const asset = isRead ? read(name ?? (navigation ? 'boot.html' : '')) : undefined;
    if (asset === undefined) {
      response.status(404).type('text/plain').send('Not found');
      return;
    }
    const type = CONTENT_TYPES[name ?? 'boot.html'];
    response.setHeader('Content-Type', type);
    if (name === 'sw.js') {
      response.setHeader('Service-Worker-Allowed', '/');
    }
    response.status(200).send(request.method === 'HEAD' ? undefined : asset);
  };
}
