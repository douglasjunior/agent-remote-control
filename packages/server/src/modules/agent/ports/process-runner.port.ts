import type { SettingKey } from '@agent-remote-control/protocol/settings';
import type { ChildProcess, StdioOptions } from 'node:child_process';


export type ProcessRunResult = {
  readonly exitCode: number;
  readonly output: string;
};

export type ProcessSpawnOptions = {
  readonly cwd?: string;
  readonly stdio?: StdioOptions;
  /** Variables added to the environment the child gets, which holds none of the server's own settings (`IChildEnvironmentPort`). */
  readonly env?: NodeJS.ProcessEnv;
  /** Variables the child gets unless the server's own environment already has them. */
  readonly defaults?: NodeJS.ProcessEnv;
  /** Settings of the catalog the child reads from its environment. */
  readonly settings?: readonly SettingKey[];
  readonly signal?: AbortSignal;
  /** The child leads a process group of its own, so a signal to the group reaches everything it starts. POSIX only: Windows ignores it. */
  readonly detached?: boolean;
};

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
