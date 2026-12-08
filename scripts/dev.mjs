import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { serverPort, waitForServer } from './lib/dev-server.mjs';
import { pnpmInvocation } from './lib/pnpm.mjs';
import { killProcessTree } from './lib/process-tree.mjs';

const port = serverPort({ env: process.env, readFile: path => readFileSync(path, 'utf8') });
const healthUrl = `http://localhost:${port}/health`;
const children = new Set();
let shuttingDown = false;
// The children print to pipes this script reads, so they color their output only when told that it reaches a terminal.
const env = process.stdout.isTTY && !process.env.NO_COLOR ? { ...process.env, FORCE_COLOR: '1' } : process.env;

function start(name, args, { longRunning = true } = {}) {
  const pnpm = pnpmInvocation(args);
  const child = spawn(pnpm.command, pnpm.args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    env,
    detached: process.platform !== 'win32',
    shell: pnpm.shell,
  });
  children.add(child);
  for (const stream of [child.stdout, child.stderr]) {
    let pending = '';
    stream.on('data', (chunk) => {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop();
      for (const line of lines) console.log(`[${name}] ${line}`);
    });
  }
  child.on('exit', (code) => {
    children.delete(child);
    if (longRunning && !shuttingDown) {
      console.error(`[dev] ${name} exited with code ${code}`);
      shutdown(code ?? 1);
    }
  });
  return child;
}

function shutdown(code = 0) {
  shuttingDown = true;
  for (const child of children) {
    try {
      killProcessTree(child.pid, {
        platform: process.platform,
        kill: (pid, signal) => process.kill(pid, signal),
        taskkill: (args) => {
          const { error } = spawnSync('taskkill', args, { stdio: 'ignore' });
          if (error) throw error;
        },
      });
    } catch (error) {
      console.error(`[dev] could not end process ${child.pid}: ${error.message}`);
    }
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const build = start('protocol', ['--filter', '@agent-remote-control/protocol', 'build'], { longRunning: false });
await new Promise((resolve) => build.on('exit', resolve));
if (build.exitCode !== 0) process.exit(build.exitCode ?? 1);

start('protocol', ['--filter', '@agent-remote-control/protocol', 'dev']);
start('server', ['--filter', '@agent-remote-control/server', 'dev']);
try {
  await waitForServer(healthUrl, { fetch, sleep, cancelled: () => shuttingDown });
} catch (error) {
  console.error(`[dev] ${error.message}`);
  shutdown(1);
}
start('web', ['--filter', '@agent-remote-control/web', 'dev']);
