import type { SettingKey } from '@agent-remote-control/protocol/settings';
import type { ChildProcess, StdioOptions } from 'node:child_process';


export type ChildSpawnOptions = {
  readonly cwd?: string;
  readonly stdio?: StdioOptions;
  /** Variables added to the environment the child gets (the `variables` of `IChildEnvironmentPort`). */
  readonly env?: NodeJS.ProcessEnv;
  /** Variables the child gets unless the server's own environment already has them. */
  readonly defaults?: NodeJS.ProcessEnv;
  /** Settings of the catalog the child reads from its environment. */
  readonly settings?: readonly SettingKey[];
  readonly signal?: AbortSignal;
  /**
   * Runs `command` as a command line of the shell, `args` appended to it: the user's shell with their functions and
   * aliases where `IUserShellPort` has one, the platform's otherwise. For a command the user or a project wrote.
   */
  readonly shell?: boolean;
  /** Ends the child and everything it started (`IChildProcessRegistryPort.terminate`) after this many milliseconds. */
  readonly timeout?: number;
  /** Whether the child leads a process group of its own. The default is yes, except for a child that inherits the terminal. */
  readonly detached?: boolean;
};

/**
 * Starts every child process of the server: its environment is built by `IChildEnvironmentPort`, it leads a process
 * group of its own where the platform has one (a child that reads the terminal stays in the foreground group, or the
 * terminal stops it), and it is registered with `IChildProcessRegistryPort`, which ends it with everything it started.
 */
export interface IChildSpawnerPort {
  spawn(command: string, args: readonly string[], options?: ChildSpawnOptions): ChildProcess;
}

export const IChildSpawnerPort = Symbol('IChildSpawnerPort');
