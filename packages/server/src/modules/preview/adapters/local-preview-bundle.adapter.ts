import { Injectable } from '@nestjs/common';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';

import type { IPreviewBundlePort, PreviewBundleFile } from '../ports/preview-bundle.port.js';


const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
};

@Injectable()
export class LocalPreviewBundleAdapter implements IPreviewBundlePort {
  async hasEntry(directory: string): Promise<boolean> {
    return (await this.file(join(directory, 'index.html'))) !== null;
  }

  async read(directory: string, urlPath: string): Promise<PreviewBundleFile | null> {
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(urlPath, 'http://preview.invalid').pathname);
    } catch {
      return null;
    }
    const root = resolve(directory);
    const target = resolve(root, `.${pathname.endsWith('/') ? `${pathname}index.html` : pathname}`);
    const inside = relative(root, target);
    if (inside === '' || inside.startsWith('..') || inside.includes(`..${sep}`) || resolve(root, inside) !== target) {
      return null;
    }
    return this.file(target);
  }

  private async file(path: string): Promise<PreviewBundleFile | null> {
    try {
      const info = await stat(path);
      if (!info.isFile()) {
        return null;
      }
      return {
        bytes: new Uint8Array(await readFile(path)),
        contentType: CONTENT_TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
        etag: `"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`,
      };
    } catch {
      return null;
    }
  }
}
