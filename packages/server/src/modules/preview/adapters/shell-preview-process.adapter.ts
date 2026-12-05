import { Inject, Injectable } from '@nestjs/common';
import { execFileSync, spawn } from 'node:child_process';

import { IChildEnvironmentPort } from '../../child-processes/ports/child-environment.port.js';
import { PREVIEW_HOST } from '../ports/preview-network.port.js';
import { type IPreviewProcess, type IPreviewProcessPort, type PreviewProcessOptions } from '../ports/preview-process.port.js';


const GRACE_MS = 5_000;
const GROUPS_SUPPORTED = process.platform !== 'win32';

function signalGroup(group: number, name: NodeJS.Signals): void {
  try {
    process.kill(-group, name);
  } catch {
    // The group is already gone.
  }
}

/**
 * The process groups of the descendants of `root`. A package manager may run its script in a group of its own
 * (pnpm 12 does), so a signal to the group of the shell alone leaves the bundler running once the package manager
 * dies without passing the signal on, as it does on `SIGKILL`.
 */
function descendantGroups(root: number): number[] {
  let table: string;
  try {
    table = execFileSync('ps', ['-A', '-o', 'pid=,ppid=,pgid='], { encoding: 'utf8' });
  } catch {
    return [];
  }
  const rows = table.split('\n').map(line => line.trim().split(/\s+/).map(Number)).filter(row => row.length === 3 && row.every(Number.isInteger));
  const descendants = new Set([root]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [pid, ppid] of rows) {
      if (descendants.has(ppid!) && !descendants.has(pid!)) {
        descendants.add(pid!);
        grew = true;
      }
    }
  }
  return [...new Set(rows.filter(([pid]) => descendants.has(pid!)).map(([, , pgid]) => pgid!))].filter(group => group !== root);
}

/**
 * Runs the command through a shell as the leader of its own process group, so a dev server that starts children
 * (a package manager running a bundler) ends with all of them: a signal to the negative pid reaches the group, and to
 * the groups its descendants started.
 */
@Injectable()
export class ShellPreviewProcessAdapter implements IPreviewProcessPort {
  constructor(@Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort) {}

  start(options: PreviewProcessOptions): IPreviewProcess {
    const child = spawn(options.command, {
      cwd: options.directory,
      shell: true,
      detached: GROUPS_SUPPORTED,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: this.environment.build({
        cwd: options.directory,
        variables: { HOST: PREVIEW_HOST, PORT: String(options.port), BROWSER: 'none', FORCE_COLOR: '0', NO_COLOR: '1' },
      }),
    });
    const outputListeners: ((text: string) => void)[] = [];
    const exitListeners: ((code: number | null) => void)[] = [];
    let exited = false;

    const signal = (name: NodeJS.Signals) => {
      try {
        if (GROUPS_SUPPORTED && child.pid !== undefined) {
          for (const group of descendantGroups(child.pid)) {
            signalGroup(group, name);
          }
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
