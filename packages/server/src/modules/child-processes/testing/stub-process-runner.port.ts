import type { ChildProcess } from 'node:child_process';

import type { ChildSpawnOptions } from '../ports/child-spawner.port.js';
import type { IProcessRunnerPort, ProcessRunResult } from '../ports/process-runner.port.js';

import { FakeRunnerProcess } from './fake-runner-process.js';


export type RecordedSpawn = {
  readonly command: string;
  readonly args: readonly string[];
  readonly options: ChildSpawnOptions | undefined;
};

export class StubProcessRunner implements IProcessRunnerPort {
  readonly runs: { command: string; args: readonly string[]; signal?: AbortSignal; cwd?: string }[] = [];
  readonly spawns: RecordedSpawn[] = [];
  readonly processes: FakeRunnerProcess[] = [];
  runResult: (command: string, args: readonly string[]) => Promise<ProcessRunResult> =
    async () => ({ exitCode: 0, output: '' });

  spawnError: Error | null = null;

  async run(
    command: string,
    args: readonly string[],
    options?: Pick<ChildSpawnOptions, 'signal' | 'cwd'>,
  ): Promise<ProcessRunResult> {
    this.runs.push({ command, args, signal: options?.signal, ...(options?.cwd === undefined ? {} : { cwd: options.cwd }) });
    return this.runResult(command, args);
  }

  async runInteractive(): Promise<number> {
    return 0;
  }

  spawn(command: string, args: readonly string[], options?: ChildSpawnOptions): ChildProcess {
    if (this.spawnError) {
      throw this.spawnError;
    }
    this.spawns.push({ command, args, options });
    const process = new FakeRunnerProcess();
    this.processes.push(process);
    return process.asChildProcess();
  }
}
