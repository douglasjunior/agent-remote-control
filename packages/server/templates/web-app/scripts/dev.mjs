import { spawn } from 'node:child_process';

const args = process.argv.slice(2);
const viteArgs = args[0] === '--' ? args.slice(1) : args;

const vite = spawn('vite', viteArgs, { stdio: 'inherit', shell: process.platform === 'win32' });

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => vite.kill(signal));
}

vite.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
