import { resolve } from 'node:path';

import { resolveRendererFile } from './renderer-files.js';


const ROOT = resolve('/app/dist/renderer');
const FILES = new Set([resolve(ROOT, 'index.html'), resolve(ROOT, 'static/js/index.js'), resolve(ROOT, 'static/font/a b.woff2')]);
const isFile = (path: string) => FILES.has(path);

const resolveUrl = (url: string) => resolveRendererFile(url, ROOT, isFile);
const index = { kind: 'file', path: resolve(ROOT, 'index.html') };

describe('resolveRendererFile', () => {
  it('should serve the file an asset address names', () => {
    expect(resolveUrl('app://arc/static/js/index.js')).toEqual({ kind: 'file', path: resolve(ROOT, 'static/js/index.js') });
    expect(resolveUrl('app://arc/static/js/index.js?v=1#x')).toEqual({ kind: 'file', path: resolve(ROOT, 'static/js/index.js') });
    expect(resolveUrl('app://arc/static/font/a%20b.woff2')).toEqual({ kind: 'file', path: resolve(ROOT, 'static/font/a b.woff2') });
  });

  it('should open index.html for the root and for the routes of the app', () => {
    expect(resolveUrl('app://arc')).toEqual(index);
    expect(resolveUrl('app://arc/')).toEqual(index);
    expect(resolveUrl('app://arc/index.html')).toEqual(index);
    expect(resolveUrl('app://arc/c/abc')).toEqual(index);
    expect(resolveUrl('app://arc/settings/general?x=1')).toEqual(index);
  });

  it('should not find a missing asset', () => {
    expect(resolveUrl('app://arc/static/js/missing.js')).toEqual({ kind: 'not-found' });
  });

  it.each([
    ['app://arc/static/..%2f..%2f..%2fetc/passwd'],
    ['app://arc/static/%2E%2E%5Cwindows'],
    ['app://arc/a%00.js'],
    ['app://arc/%E0%A4%A'],
    ['app://arc/static%5Cjs%5Cindex.js'],
  ])('should refuse a path that leaves the folder or cannot be read as one (%s)', (url) => {
    expect(resolveUrl(url)).toEqual({ kind: 'not-found' });
  });

  it('should resolve dot segments before reading the path, so they never climb out of the folder', () => {
    expect(resolveUrl('app://arc/../../etc/passwd')).toEqual(index);
    expect(resolveUrl('app://arc/%2e%2e/%2e%2e/etc/passwd')).toEqual(index);
    expect(resolveUrl('app://arc/static/../../secret.txt')).toEqual({ kind: 'not-found' });
  });

  it('should answer only the arc host of the app scheme', () => {
    expect(resolveUrl('app://other/index.html')).toEqual({ kind: 'not-found' });
    expect(resolveUrl('http://arc/index.html')).toEqual({ kind: 'not-found' });
    expect(resolveUrl('not a url')).toEqual({ kind: 'not-found' });
  });
});
