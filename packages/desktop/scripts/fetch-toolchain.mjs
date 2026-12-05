// Downloads the Node.js (pnpm through Corepack, and MinGit on Windows) the app runs the server with into build/resources/toolchain.
// Usage: node scripts/fetch-toolchain.mjs [--platform <platform>] [--arch <arch>]
// The target is the machine that runs the script unless the flags say otherwise; archives are unpacked with the
// system's `tar`, so a cross target works only when this machine can unpack its archive format and run its Node.js (the pnpm step).
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { fetchToolchain, normalizeNodeVersion, parsePnpmVersion, resolveTarget } from './lib/toolchain.mjs';


const desktopDir = resolve(import.meta.dirname, '..');
const outDir = join(desktopDir, 'build', 'resources', 'toolchain');

const { values } = parseArgs({ options: { platform: { type: 'string' }, arch: { type: 'string' } } });
const target = resolveTarget(values.platform ?? process.platform, values.arch ?? process.arch);
const nodeVersion = normalizeNodeVersion(await readFile(resolve(desktopDir, '../../.node-version'), 'utf8'));
const pnpmVersion = parsePnpmVersion(JSON.parse(await readFile(resolve(desktopDir, '../../package.json'), 'utf8')).packageManager);

// Windows ships bsdtar, which unpacks zip files; a GNU tar earlier on the PATH (Git Bash) does not.
const tar = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

await fetchToolchain({
  target,
  nodeVersion,
  pnpmVersion,
  outDir,
  deps: {
    fetch: url => fetch(url, {
      headers: {
        'user-agent': 'arc-desktop-build',
        // The GitHub API rate-limits anonymous requests, which shared CI runners exhaust.
        ...(url.startsWith('https://api.github.com/') && process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
    }),
    readText: path => readFile(path, 'utf8').catch(() => undefined),
    writeFile,
    mkdir: path => mkdir(path, { recursive: true }).then(() => undefined),
    remove: path => rm(path, { recursive: true, force: true }),
    extract: (archive, destination, stripComponents) => new Promise((done, fail) => {
      const args = ['-xf', archive, '-C', destination];
      if (stripComponents > 0) {
        args.push(`--strip-components=${stripComponents}`);
      }
      const child = spawn(tar, args, { stdio: 'inherit' });
      child.once('error', fail);
      child.once('exit', code => code === 0 ? done() : fail(new Error(`tar exited with ${code}.`)));
    }),
    run: (command, args, env) => new Promise((done, fail) => {
      const child = spawn(command, args, { stdio: 'inherit', env: { ...process.env, ...env }, windowsHide: true });
      child.once('error', fail);
      child.once('exit', code => code === 0 ? done() : fail(new Error(`${command} ${args.join(' ')} exited with ${code}.`)));
    }),
    log: message => console.log(message),
  },
});
