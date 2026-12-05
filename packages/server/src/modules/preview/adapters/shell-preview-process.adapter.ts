import { Inject, Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';

import { IChildEnvironmentPort } from '../../child-processes/ports/child-environment.port.js';
import { IChildProcessRegistryPort } from '../../child-processes/ports/child-process-registry.port.js';
import { PREVIEW_HOST } from '../ports/preview-network.port.js';
import { type IPreviewProcess, type IPreviewProcessPort, type PreviewProcessOptions } from '../ports/preview-process.port.js';


const GROUPS_SUPPORTED = process.platform !== 'win32';

/**
 * Runs the command through a shell as the leader of its own process group, so a dev server that starts children
 * (a package manager running a bundler) ends with all of them: `IChildProcessRegistryPort` signals the group and every
 * descendant, on `stop` and when the server shuts down.
 */
@Injectable()
export class ShellPreviewProcessAdapter implements IPreviewProcessPort {
  constructor(
    @Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort,
    @Inject(IChildProcessRegistryPort) private readonly registry: IChildProcessRegistryPort,
  ) {}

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
    this.registry.register(child, { leadsGroup: GROUPS_SUPPORTED });
    const outputListeners: ((text: string) => void)[] = [];
    const exitListeners: ((code: number | null) => void)[] = [];

    const collect = (chunk: Buffer) => outputListeners.forEach(listener => listener(chunk.toString('utf8')));
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    child.on('error', (error) => {
      outputListeners.forEach(listener => listener(`${error.message}\n`));
    });
    child.on('close', code => exitListeners.forEach(listener => listener(code)));

    return {
      onOutput: listener => void outputListeners.push(listener),
      onExit: listener => void exitListeners.push(listener),
      stop: () => this.registry.terminate(child),
    };
  }
}
