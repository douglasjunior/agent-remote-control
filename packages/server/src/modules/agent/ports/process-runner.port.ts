import type { ChildProcess } from 'node:child_process';

import type { ChildSpawnOptions } from '../../child-processes/ports/child-spawner.port.js';


export type ProcessRunResult = {
  readonly exitCode: number;
  readonly output: string;
};

export type ProcessSpawnOptions = ChildSpawnOptions;

export interface IProcessRunnerPort {
  run(
    command: string,
    args: readonly string[],
    options?: Pick<ProcessSpawnOptions, 'signal' | 'cwd'>,
  ): Promise<ProcessRunResult>;
  runInteractive(command: string, args: readonly string[]): Promise<number>;
  spawn(
    command: string,
    args: readonly string[],
    options?: ProcessSpawnOptions,
  ): ChildProcess;
}

export const IProcessRunnerPort = Symbol('IProcessRunnerPort');
