import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import { PREVIEW_HOST } from '../ports/preview-network.port.js';


const gzipAsync = promisify(gzip);

const COMPRESSIBLE = /^(text\/|application\/(javascript|json|xml|manifest\+json|wasm)|image\/svg\+xml)/i;
/** A body smaller than this does not repay the gzip header. */
export const MIN_COMPRESSED_BYTES = 1024;

/** Headers a hop does not pass on, or that this host sets itself once it re-encodes the body. */
const RESPONSE_HEADERS_DROPPED = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-length',
  'content-encoding',
  'strict-transport-security',
]);
const REQUEST_HEADERS_DROPPED = new Set(['host', 'connection', 'keep-alive', 'content-length', 'accept-encoding', 'origin', 'referer', 'transfer-encoding', 'upgrade']);

/** A request path starts with a single `/` and holds no control character, so it cannot name another host or split a header. */
export function isSafeRequestPath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !path.startsWith('/\\') && ![...path].some(character => character.charCodeAt(0) <= 0x20 || character.charCodeAt(0) === 0x7f);
}

export function isCompressible(contentType: string | undefined): boolean {
  return contentType !== undefined && COMPRESSIBLE.test(contentType);
}

export function gzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  return gzipAsync(bytes);
}

export function headerValue(headers: readonly (readonly [string, string])[], name: string): string | undefined {
  return headers.find(([key]) => key.toLowerCase() === name)?.[1];
}

/** What the dev server gets of the browser's request: its own host and origin, an uncompressed answer, no hop headers. */
export function upstreamRequestHeaders(headers: readonly (readonly [string, string])[], port: number, bodyLength: number): [string, string][] {
  return [
    ...headers.filter(([name]) => !REQUEST_HEADERS_DROPPED.has(name.toLowerCase())).map(([name, value]) => [name, value] as [string, string]),
    ['host', `${PREVIEW_HOST}:${port}`],
    ['accept-encoding', 'identity'],
    ...(bodyLength > 0 ? [['content-length', String(bodyLength)] as [string, string]] : []),
  ];
}

/** What the browser gets of the dev server's answer; a redirect to the dev server's own address stays on the preview origin. */
export function downstreamResponseHeaders(headers: readonly (readonly [string, string])[], port: number): [string, string][] {
  const own = `http://${PREVIEW_HOST}:${port}`;
  return headers
    .filter(([name]) => !RESPONSE_HEADERS_DROPPED.has(name.toLowerCase()))
    .map(([name, value]) => [name, name.toLowerCase() === 'location' && value.startsWith(own) ? value.slice(own.length) || '/' : value] as [string, string]);
}
