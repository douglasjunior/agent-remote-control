// Usage: node scripts/verify-appimage.mjs <AppImage> <latest-linux.yml> — checks the packaged AppImage against its
// update information, its electron-updater feed and its .zsync (scripts/lib/appimage-verification.mjs). Linux only.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

import { verifyAppImage } from './lib/appimage-verification.mjs';
import { readRange } from './lib/file-range.mjs';


const [appImage, feed] = process.argv.slice(2).map(path => resolve(path));
console.log(await verifyAppImage({
  appImage,
  feed,
  config: resolve(import.meta.dirname, '..', 'electron-builder.yml'),
  deps: {
    readText: path => readFile(path, 'utf8'),
    read: readRange,
    size: path => stat(path).then(file => file.size),
    hash: (path, algorithm, encoding) => new Promise((done, fail) => {
      const hash = createHash(algorithm);
      createReadStream(path).on('error', fail).on('data', chunk => hash.update(chunk)).on('end', () => done(hash.digest(encoding)));
    }),
    run: (command, args) => promisify(execFile)(command, args).then(({ stdout }) => stdout),
  },
}));
