import type { ChildProcess } from 'node:child_process';

import type { ChildSpawnOptions } from './child-spawner.port.js';


export type ProcessRunResult = {
  readonly exitCode: number;
  readonly output: string;
};

export type ProcessRunOptions = Pick<ChildSpawnOptions, 'signal' | 'cwd'> & {
  /** Written to the child's stdin, which then ends. Left out, the child has no stdin. */
  readonly input?: string;
};

export interface IProcessRunnerPort {
  run(
    command: string,
    args: readonly string[],
    options?: ProcessRunOptions,
  ): Promise<ProcessRunResult>;
  runInteractive(command: string, args: readonly string[]): Promise<number>;
  spawn(
    command: string,
    args: readonly string[],
    options?: ChildSpawnOptions,
  ): ChildProcess;
}

export const IProcessRunnerPort = Symbol('IProcessRunnerPort');
