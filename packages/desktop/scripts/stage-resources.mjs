// Builds the server and the web app into build/resources, for electron-builder's `extraResources`.
// Run it after fetch-toolchain.mjs, on a machine of the target's platform and architecture.
import { spawn } from 'node:child_process';
import { access, cp, readdir, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { stageResources } from './lib/staging.mjs';


const desktopDir = resolve(import.meta.dirname, '..');
const windows = process.platform === 'win32';

await stageResources({
  repoRoot: resolve(desktopDir, '../..'),
  outDir: join(desktopDir, 'build', 'resources'),
  platform: process.platform,
  pnpm: windows ? 'pnpm.cmd' : 'pnpm',
  env: process.env,
  deps: {
    run: (command, args, options) => new Promise((done, fail) => {
      // pnpm.cmd is a batch file, which Windows starts only through a shell.
      const child = spawn(command, args, { ...options, stdio: 'inherit', shell: windows && command.endsWith('.cmd') });
      child.once('error', fail);
      child.once('exit', code => code === 0 ? done() : fail(new Error(`${command} ${args.join(' ')} exited with ${code}.`)));
    }),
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
