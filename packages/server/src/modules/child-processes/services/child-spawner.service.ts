import { Inject, Injectable } from '@nestjs/common';
import { spawn as crossSpawn } from 'cross-spawn';
import { spawn as nodeSpawn, type ChildProcess, type StdioOptions } from 'node:child_process';

import { IUserShellPort } from '../../paths/ports/user-shell.port.js';
import { IChildEnvironmentPort } from '../ports/child-environment.port.js';
import { IChildProcessRegistryPort } from '../ports/child-process-registry.port.js';
import type { ChildSpawnOptions, IChildSpawnerPort } from '../ports/child-spawner.port.js';
import { isWindows } from '../utils/platform.util.js';


/**
 * Loads the snapshot of the user's functions and aliases, then runs the command line. `eval` parses it after the
 * snapshot is loaded: zsh parses a `-c` script whole, before any of it runs, and expands an alias only while parsing.
 */
const COMMAND_SHELL_SCRIPT = '. "$1"; eval "$2"';

/**
 * On Windows, npm, pnpm and yarn install a CLI as a `.cmd` shim, and Node.js refuses to spawn one without a shell
 * (CVE-2024-27980). `cross-spawn` runs it through `cmd.exe` with the arguments quoted for it, and leaves a command that
 * already runs through a shell alone. Elsewhere a command line runs in the user's shell, as in their terminal, when
 * `IUserShellPort` has one.
 */
@Injectable()
export class ChildSpawnerService implements IChildSpawnerPort {
  constructor(
    @Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort,
    @Inject(IChildProcessRegistryPort) private readonly registry: IChildProcessRegistryPort,
    @Inject(IUserShellPort) private readonly userShell: IUserShellPort,
  ) {}

  spawn(command: string, args: readonly string[], options: ChildSpawnOptions = {}): ChildProcess {
    const leadsGroup = !isWindows() && (options.detached ?? !this.sharesTerminal(options.stdio));
    const commandShell = options.shell === true && !isWindows() ? this.userShell.commandShell() : null;
    const [file, fileArgs, shell] = commandShell === null
      ? [command, [...args], options.shell]
      : [commandShell.path, ['-c', COMMAND_SHELL_SCRIPT, 'arc', commandShell.snapshot, [command, ...args].join(' ')], false];
    const child = (isWindows() ? crossSpawn : nodeSpawn)(file, fileArgs, {
      cwd: options.cwd,
      stdio: options.stdio,
      env: this.environment.build({ cwd: options.cwd, settings: options.settings, defaults: options.defaults, variables: options.env }),
      signal: options.signal,
      shell,
      ...(leadsGroup ? { detached: true } : {}),
    });
    this.registry.register(child, { leadsGroup });
    if (options.timeout !== undefined) {
      this.endAfter(child, options.timeout);
    }
    return child;
  }

  /** Ends the child with everything it started, the command of a shell that does not exec it included, once `ms` pass. */
  private endAfter(child: ChildProcess, ms: number): void {
    const timer = setTimeout(() => void this.registry.terminate(child), ms);
    timer.unref();
    child.once('close', () => clearTimeout(timer));
  }

  private sharesTerminal(stdio: StdioOptions | undefined): boolean {
    return stdio === 'inherit' || (Array.isArray(stdio) && stdio.includes('inherit'));
  }
}
