// Builds what the app runs (protocol, server, web app for the other devices and the main process), starts the Rsbuild dev
// server of the renderer, then starts Electron on them: the window loads the dev server, with hot reloading. The server
// runs with the Node.js that runs this script, since development has no bundled toolchain.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { pnpmInvocation } from '../../../scripts/lib/pnpm.mjs';


const root = resolve(import.meta.dirname, '../../..');
const desktopDir = resolve(import.meta.dirname, '..');
const rendererPort = process.env.ARC_DEV_RENDERER_PORT ?? '5174';
const rendererUrl = `http://127.0.0.1:${rendererPort}`;

for (const [name, script] of [['protocol', 'build'], ['server', 'build'], ['web', 'build'], ['desktop', 'build:main']]) {
  const pnpm = pnpmInvocation(['--filter', `@agent-remote-control/${name}`, script]);
  const build = spawnSync(pnpm.command, pnpm.args, { cwd: root, stdio: 'inherit', shell: pnpm.shell });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

// Started through Node.js itself, so that stopping the process stops the dev server and no wrapper outlives it.
const rsbuild = resolve(dirname(createRequire(import.meta.url).resolve('@rsbuild/core/package.json')), 'bin/rsbuild.js');
const renderer = spawn(process.execPath, [rsbuild, 'dev'], {
  cwd: desktopDir,
  stdio: 'inherit',
  env: { ...process.env, ARC_DEV_RENDERER_PORT: rendererPort },
});
let app;
const stop = (signal) => {
  renderer.kill(signal);
  app?.kill(signal);
};
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => stop(signal));
}
renderer.on('exit', (code) => {
  if (!app) {
    process.exit(code ?? 1);
  }
});

for (let attempt = 0; ; attempt++) {
  try {
    if ((await fetch(rendererUrl)).ok) {
      break;
    }
  } catch {
    // The dev server is still starting.
  }
  if (attempt >= 120) {
    console.error(`The renderer's dev server did not answer at ${rendererUrl}.`);
    stop('SIGTERM');
    process.exit(1);
  }
  await sleep(500);
}

const electron = createRequire(import.meta.url)('electron');
app = spawn(electron, ['.', ...process.argv.slice(2)], {
  cwd: desktopDir,
  stdio: 'inherit',
  env: { ...process.env, ARC_DEV_NODE: process.execPath, ARC_DEV_RENDERER_URL: rendererUrl },
});
app.on('exit', (code) => {
  renderer.kill('SIGTERM');
  process.exit(code ?? 0);
});
