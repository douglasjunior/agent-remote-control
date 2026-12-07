import { Inject, Injectable } from '@nestjs/common';
import { spawn as crossSpawn } from 'cross-spawn';
import { spawn as nodeSpawn, type ChildProcess, type StdioOptions } from 'node:child_process';

import { IChildEnvironmentPort } from '../ports/child-environment.port.js';
import { IChildProcessRegistryPort } from '../ports/child-process-registry.port.js';
import type { ChildSpawnOptions, IChildSpawnerPort } from '../ports/child-spawner.port.js';
import { isWindows } from '../utils/platform.util.js';


/**
 * On Windows, npm, pnpm and yarn install a CLI as a `.cmd` shim, and Node.js refuses to spawn one without a shell
 * (CVE-2024-27980). `cross-spawn` runs it through `cmd.exe` with the arguments quoted for it, and leaves a command that
 * already runs through a shell alone.
 */
@Injectable()
export class ChildSpawnerService implements IChildSpawnerPort {
  constructor(
    @Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort,
    @Inject(IChildProcessRegistryPort) private readonly registry: IChildProcessRegistryPort,
  ) {}

  spawn(command: string, args: readonly string[], options: ChildSpawnOptions = {}): ChildProcess {
    const leadsGroup = !isWindows() && (options.detached ?? !this.sharesTerminal(options.stdio));
    const child = (isWindows() ? crossSpawn : nodeSpawn)(command, [...args], {
      cwd: options.cwd,
      stdio: options.stdio,
      env: this.environment.build({ cwd: options.cwd, settings: options.settings, defaults: options.defaults, variables: options.env }),
      signal: options.signal,
      shell: options.shell,
      timeout: options.timeout,
      ...(leadsGroup ? { detached: true } : {}),
    });
    this.registry.register(child, { leadsGroup });
    return child;
  }

  private sharesTerminal(stdio: StdioOptions | undefined): boolean {
    return stdio === 'inherit' || (Array.isArray(stdio) && stdio.includes('inherit'));
  }
}
