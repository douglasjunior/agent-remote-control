import { Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';

import { PREVIEW_HOST } from '../ports/preview-network.port.js';
import { type IPreviewProcess, type IPreviewProcessPort, type PreviewProcessOptions } from '../ports/preview-process.port.js';


const GRACE_MS = 5_000;
const GROUPS_SUPPORTED = process.platform !== 'win32';

/**
 * Runs the command through a shell as the leader of its own process group, so a dev server that starts children
 * (a package manager running a bundler) ends with all of them: a signal to the negative pid reaches the group.
 */
@Injectable()
export class ShellPreviewProcessAdapter implements IPreviewProcessPort {
  start(options: PreviewProcessOptions): IPreviewProcess {
    const child = spawn(options.command, {
      cwd: options.directory,
      shell: true,
      detached: GROUPS_SUPPORTED,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, HOST: PREVIEW_HOST, PORT: String(options.port), BROWSER: 'none', FORCE_COLOR: '0', NO_COLOR: '1' },
    });
    const outputListeners: ((text: string) => void)[] = [];
    const exitListeners: ((code: number | null) => void)[] = [];
    let exited = false;

    const signal = (name: NodeJS.Signals) => {
      try {
        if (GROUPS_SUPPORTED && child.pid !== undefined) {
          process.kill(-child.pid, name);
        } else {
          child.kill(name);
        }
      } catch {
        // The group is already gone.
      }
    };
    const killOnExit = () => signal('SIGKILL');
    process.once('exit', killOnExit);

    const collect = (chunk: Buffer) => outputListeners.forEach(listener => listener(chunk.toString('utf8')));
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', (error) => {
      outputListeners.forEach(listener => listener(`${error.message}\n`));
    });
    child.on('close', (code) => {
      exited = true;
      process.off('exit', killOnExit);
      exitListeners.forEach(listener => listener(code));
    });

    return {
      onOutput: listener => void outputListeners.push(listener),
      onExit: listener => void exitListeners.push(listener),
      stop: () => new Promise((resolve) => {
        if (exited) {
          resolve();
          return;
        }
        const forceKill = setTimeout(() => signal('SIGKILL'), GRACE_MS);
        child.once('close', () => {
          clearTimeout(forceKill);
          resolve();
        });
        signal('SIGTERM');
      }),
    };
  }
}
