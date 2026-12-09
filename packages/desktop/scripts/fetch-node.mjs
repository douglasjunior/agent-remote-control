// Downloads the Node.js the app runs the server with into build/resources/node.
// Usage: node scripts/fetch-node.mjs [--platform <platform>] [--arch <arch>]
// The target is the machine that runs the script unless the flags say otherwise; archives are unpacked with the
// system's `tar`, so a cross target works only when this machine can unpack its archive format.
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { fetchNode, normalizeNodeVersion, resolveTarget } from './lib/node-runtime.mjs';


const desktopDir = resolve(import.meta.dirname, '..');
const outDir = join(desktopDir, 'build', 'resources', 'node');

const { values } = parseArgs({ options: { platform: { type: 'string' }, arch: { type: 'string' } } });
const target = resolveTarget(values.platform ?? process.platform, values.arch ?? process.arch);
const nodeVersion = normalizeNodeVersion(await readFile(resolve(desktopDir, '../../.node-version'), 'utf8'));

// Windows ships bsdtar, which unpacks zip files; a GNU tar earlier on the PATH (Git Bash) does not.
const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

await fetchNode({
  target,
  nodeVersion,
  outDir,
  deps: {
    fetch: url => fetch(url, { headers: { 'user-agent': 'arc-desktop-build' } }),
    readText: path => readFile(path, 'utf8').catch(() => undefined),
    writeFile,
    mkdir: path => mkdir(path, { recursive: true }).then(() => undefined),
    remove: path => rm(path, { recursive: true, force: true }),
    rename,
    extract: (archive, destination, stripComponents) => new Promise((done, fail) => {
      const child = spawn(tar, ['-xf', archive, '-C', destination, `--strip-components=${stripComponents}`], { stdio: 'inherit' });
      child.once('error', fail);
      child.once('exit', code => code === 0 ? done() : fail(new Error(`tar exited with ${code}.`)));
    }),
    log: message => console.log(message),
  },
});
