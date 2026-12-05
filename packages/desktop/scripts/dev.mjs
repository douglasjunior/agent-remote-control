// Builds what the app runs (protocol, server, web app and the main process), then starts Electron on them. The server
// runs with the Node.js that runs this script, since development has no bundled toolchain.
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';


const root = resolve(import.meta.dirname, '../../..');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

for (const name of ['protocol', 'server', 'web', 'desktop']) {
  const build = spawnSync(pnpm, ['--filter', `@agent-remote-control/${name}`, 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }
}

const electron = createRequire(import.meta.url)('electron');
const app = spawn(electron, ['.', ...process.argv.slice(2)], {
  cwd: resolve(import.meta.dirname, '..'),
  stdio: 'inherit',
  env: { ...process.env, ARC_DEV_NODE: process.execPath },
});
app.on('exit', code => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => app.kill(signal));
}
