import { Inject, Injectable } from '@nestjs/common';
import type { ChildProcess } from 'node:child_process';

import { IChildEnvironmentPort } from '../../child-processes/ports/child-environment.port.js';
import { IChildProcessRegistryPort } from '../../child-processes/ports/child-process-registry.port.js';
import type { ProcessSpawnOptions } from '../ports/process-runner.port.js';

import { NodeProcessRunnerAdapter } from './node-process-runner.adapter.js';


/**
 * The runner every module starts its CLIs and commands with. `run` and `runInteractive` start their process through
 * `spawn`, so each child gets the environment of `IChildEnvironmentPort`, with `options.env` added over it, and is
 * registered with `IChildProcessRegistryPort`, which ends it with everything it started when the server shuts down.
 */
@Injectable()
export class ManagedProcessRunnerAdapter extends NodeProcessRunnerAdapter {
  constructor(
    @Inject(IChildEnvironmentPort) private readonly environment: IChildEnvironmentPort,
    @Inject(IChildProcessRegistryPort) private readonly registry: IChildProcessRegistryPort,
  ) {
    super();
  }

  override spawn(command: string, args: readonly string[], options?: ProcessSpawnOptions): ChildProcess {
    const env = this.environment.build({ cwd: options?.cwd, settings: options?.settings, defaults: options?.defaults, variables: options?.env });
    const child = super.spawn(command, args, { ...options, env });
    this.registry.register(child);
    return child;
  }
}
