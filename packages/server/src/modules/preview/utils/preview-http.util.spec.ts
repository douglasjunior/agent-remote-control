import { gunzipSync } from 'node:zlib';

import {
  downstreamResponseHeaders,
  gzipBytes,
  headerValue,
  isCompressible,
  isSafeRequestPath,
  upstreamRequestHeaders,
} from './preview-http.util.js';


describe('preview HTTP helpers', () => {
  it.each(['/', '/a/b.js?x=1#h', '/%2e%2e/x', '/@vite/client'])('should take %s as a path', (path) => {
    expect(isSafeRequestPath(path)).toBe(true);
  });

  it.each(['', 'a', '//host/x', '/\\host', 'http://host/', '/a\r\nB: c', '/a b', '/a\u0000', '/a\u007f'])('should refuse %j as a path', (path) => {
    expect(isSafeRequestPath(path)).toBe(false);
  });

  it('should compress text and scripts, not images or fonts, and not a missing type', () => {
    expect(isCompressible('text/html; charset=utf-8')).toBe(true);
    expect(isCompressible('application/javascript')).toBe(true);
    expect(isCompressible('image/svg+xml')).toBe(true);
    expect(isCompressible('image/png')).toBe(false);
    expect(isCompressible('font/woff2')).toBe(false);
    expect(isCompressible(undefined)).toBe(false);
  });

  it('should gzip bytes that gunzip back', async () => {
    expect(gunzipSync(await gzipBytes(new TextEncoder().encode('hello'))).toString()).toBe('hello');
  });

  it('should read a header whatever its case', () => {
    expect(headerValue([['Content-Type', 'text/css']], 'content-type')).toBe('text/css');
    expect(headerValue([], 'etag')).toBeUndefined();
  });

  it('should address the dev server as itself, asking for an uncompressed answer', () => {
    expect(upstreamRequestHeaders([['Host', 'x'], ['Cookie', 'a=1'], ['Origin', 'https://x'], ['Referer', 'https://x/'], ['Accept-Encoding', 'br']], 5200, 0)).toEqual([
      ['Cookie', 'a=1'],
      ['host', '127.0.0.1:5200'],
      ['accept-encoding', 'identity'],
    ]);
    expect(upstreamRequestHeaders([], 5200, 3)).toContainEqual(['content-length', '3']);
  });

  it('should keep a redirect of the dev server on the preview origin and drop the headers the host sets', () => {
    expect(downstreamResponseHeaders([
      ['Location', 'http://127.0.0.1:5200/x'],
      ['Location', 'http://127.0.0.1:5200'],
      ['Location', 'https://other.example/'],
      ['Content-Length', '1'],
      ['Content-Encoding', 'gzip'],
      ['Strict-Transport-Security', 'max-age=1'],
      ['X-Keep', '1'],
    ], 5200)).toEqual([['Location', '/x'], ['Location', '/'], ['Location', 'https://other.example/'], ['X-Keep', '1']]);
  });
});
