import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseEnv } from 'node:util';

/**
 * The port of the server, from the environment or `.env`. The file is only read here: loaded into `process.env`, its
 * values would reach the server unexpanded (`$HOME/...` taken literally) and win over the server's own `.env` loading,
 * which expands them.
 */
function serverPort() {
  if (process.env.PORT) return process.env.PORT;
  try {
    return parseEnv(readFileSync('.env', 'utf8')).PORT || '3000';
  } catch {
    return '3000';
  }
}

const port = serverPort();
const healthUrl = `http://localhost:${port}/health`;
const children = new Set();
let shuttingDown = false;

/**
 * The pnpm that runs this script, from `npm_execpath`. A bare `pnpm` fails on Windows, where the command on the PATH is
 * a `.cmd` shim that `spawn` only runs through a shell.
 */
function pnpmCommand(args) {
  const execPath = process.env.npm_execpath;
  if (execPath && /\.[cm]?js$/.test(execPath)) return { command: process.execPath, args: [execPath, ...args] };
  if (execPath && /\.exe$/i.test(execPath)) return { command: execPath, args };
  return { command: 'pnpm', args, shell: process.platform === 'win32' };
}

function start(name, args, { longRunning = true } = {}) {
  const pnpm = pnpmCommand(args);
  const child = spawn(pnpm.command, pnpm.args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    shell: pnpm.shell ?? false,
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
      process.kill(process.platform === 'win32' ? child.pid : -child.pid, 'SIGTERM');
    } catch {
      // already gone
    }
  }
  process.exit(code);
}

async function waitForServer() {
  while (!shuttingDown) {
    try {
      if ((await fetch(healthUrl)).ok) return;
    } catch {
      // not listening yet
    }
    await sleep(500);
  }
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const build = start('protocol', ['--filter', '@agent-remote-control/protocol', 'build'], { longRunning: false });
await new Promise((resolve) => build.on('exit', resolve));
if (build.exitCode !== 0) process.exit(build.exitCode ?? 1);

start('protocol', ['--filter', '@agent-remote-control/protocol', 'dev']);
start('server', ['--filter', '@agent-remote-control/server', 'dev']);
await waitForServer();
start('web', ['--filter', '@agent-remote-control/web', 'dev']);
