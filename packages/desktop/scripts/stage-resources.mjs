// Builds the server and the web app into build/resources, for electron-builder's `extraResources`.
// Run it after fetch-toolchain.mjs, on a machine of the target's platform and architecture.
import { spawn } from 'node:child_process';
import { access, cp, readdir, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { pnpmInvocation } from '../../../scripts/lib/pnpm.mjs';

import { stageResources } from './lib/staging.mjs';


const desktopDir = resolve(import.meta.dirname, '..');

function run(command, args, options) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { ...options, stdio: 'inherit' });
    child.once('error', fail);
    child.once('exit', code => code === 0 ? done() : fail(new Error(`${command} ${args.join(' ')} exited with ${code}.`)));
  });
}

await stageResources({
  repoRoot: resolve(desktopDir, '../..'),
  outDir: join(desktopDir, 'build', 'resources'),
  platform: process.platform,
  env: process.env,
  deps: {
    run,
    runPnpm: (args, options) => {
      const pnpm = pnpmInvocation(args);
      return run(pnpm.command, pnpm.args, { ...options, shell: pnpm.shell });
    },
    exists: path => access(path).then(() => true, () => false),
    listDirectories: path => readdir(path, { withFileTypes: true }).then(
      entries => entries.filter(entry => entry.isDirectory()).map(entry => entry.name),
      () => [],
    ),
    sizeOf: async function sizeOf(path) {
      const entries = await readdir(path, { withFileTypes: true });
      const sizes = await Promise.all(entries.map(entry => entry.isDirectory()
        ? sizeOf(join(path, entry.name))
        : stat(join(path, entry.name)).then(file => file.size, () => 0)));
      return sizes.reduce((total, size) => total + size, 0);
    },
    remove: path => rm(path, { recursive: true, force: true }),
    copy: (from, to) => cp(from, to, { recursive: true, verbatimSymlinks: true }),
    log: message => console.log(message),
  },
});
