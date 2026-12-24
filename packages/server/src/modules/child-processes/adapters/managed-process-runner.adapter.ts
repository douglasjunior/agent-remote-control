import { Inject, Injectable } from '@nestjs/common';
import type { ChildProcess } from 'node:child_process';

import { type ChildSpawnOptions, IChildSpawnerPort } from '../ports/child-spawner.port.js';
import type { IProcessRunnerPort, ProcessRunOptions, ProcessRunResult } from '../ports/process-runner.port.js';


/**
 * The runner every module starts its CLIs and commands with. `run` and `runInteractive` start their process through
 * `spawn`, which goes through `IChildSpawnerPort`: the child gets the managed environment, with `options.env` added
 * over it, and is registered so the server ends it with everything it started.
 */
@Injectable()
export class ManagedProcessRunnerAdapter implements IProcessRunnerPort {
  constructor(@Inject(IChildSpawnerPort) private readonly spawner: IChildSpawnerPort) {}

  spawn(command: string, args: readonly string[], options?: ChildSpawnOptions): ChildProcess {
    return this.spawner.spawn(command, args, options);
  }

  run(
    command: string,
    args: readonly string[],
    options?: ProcessRunOptions,
  ): Promise<ProcessRunResult> {
    return new Promise((resolve) => {
      const child = this.spawn(command, args, {
        cwd: options?.cwd,
        stdio: [options?.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
        signal: options?.signal,
      });

      let output = '';
      const collect = (chunk: Buffer) => {
        output += chunk.toString('utf8');
      };
      child.stdout?.on('data', collect);
      child.stderr?.on('data', collect);

      child.on('error', (error: Error) => {
        resolve({
          exitCode: 1,
          output: output + (error.message || String(error)),
        });
      });
      child.on('close', (code) => {
        resolve({ exitCode: code ?? 1, output });
      });

      if (options?.input !== undefined) {
        // A child that ends without reading breaks the pipe; its exit code and output tell what happened.
        child.stdin?.on('error', () => undefined);
        child.stdin?.end(options.input);
      }
    });
  }

  runInteractive(command: string, args: readonly string[]): Promise<number> {
    return new Promise((resolve) => {
      const child = this.spawn(command, args, { stdio: 'inherit' });
      child.on('error', () => resolve(1));
      child.on('close', code => resolve(code ?? 0));
    });
  }
}
