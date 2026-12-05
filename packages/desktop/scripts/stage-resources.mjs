// Builds the server and the web app into build/resources, for electron-builder's `extraResources`.
// Run it after fetch-toolchain.mjs, on a machine of the target's platform and architecture.
import { spawn } from 'node:child_process';
import { access, cp, readdir, rm } from 'node:fs/promises';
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
    list: path => readdir(path).catch(() => []),
    remove: path => rm(path, { recursive: true, force: true }),
    copy: (from, to) => cp(from, to, { recursive: true, verbatimSymlinks: true }),
    log: message => console.log(message),
  },
});
