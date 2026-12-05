// Starts the server staged in build/resources with the toolchain's Node.js and checks that /health answers.
// Run it after stage-resources.mjs and before electron-builder.
import { spawn } from 'node:child_process';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { runSmoke } from './lib/smoke.mjs';


const desktopDir = resolve(import.meta.dirname, '..');

await runSmoke({
  resourcesDir: join(desktopDir, 'build', 'resources'),
  platform: process.platform,
  deps: {
    freePort: () => new Promise((done, fail) => {
      const probe = createServer();
      probe.once('error', fail);
      probe.listen(0, '127.0.0.1', () => {
        const { port } = probe.address();
        probe.close(() => done(port));
      });
    }),
    makeTempDir: () => mkdtemp(join(tmpdir(), 'arc-smoke-')),
    removeDir: path => rm(path, { recursive: true, force: true }),
    exists: path => access(path).then(() => true, () => false),
    start: (command, args, options) => {
      const child = spawn(command, args, { ...options, env: { ...process.env, ...options.env }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
      let output = '';
      for (const stream of [child.stdout, child.stderr]) {
        stream.setEncoding('utf8').on('data', (chunk) => {
          output = (output + chunk).slice(-8_000);
        });
      }
      const exited = new Promise((done) => {
        child.once('error', () => done(null));
        child.once('exit', done);
      });
      return {
        exited,
        output: () => output,
        stop: async () => {
          const signal = (name) => {
            try {
              // The server's children share its process group on POSIX.
              if (process.platform === 'win32') {
                child.kill(name);
              } else {
                process.kill(-child.pid, name);
              }
            } catch {
              // The process is already gone.
            }
          };
          signal('SIGTERM');
          const timer = new AbortController();
          const exitedInTime = await Promise.race([
            exited.then(() => true),
            sleep(5_000, undefined, { signal: timer.signal }).then(() => false, () => true),
          ]);
          timer.abort();
          if (!exitedInTime) {
            signal('SIGKILL');
          }
        },
      };
    },
    fetch: url => fetch(url),
    sleep: ms => sleep(ms),
    log: message => console.log(message),
  },
});
