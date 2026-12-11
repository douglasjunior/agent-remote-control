export type WorkspaceCommandResult = {
  readonly exitCode: number;
  /** What the command wrote, standard output then standard error. */
  readonly output: string;
};

export type WorkspaceCommandOptions = {
  readonly timeoutMs?: number;
  /** Variables the command gets on top of the environment of every child. */
  readonly env?: Readonly<Record<string, string>>;
};

/** Runs the commands that prepare working trees: git and the set-up command of a project. */
export interface IWorkspaceCommandPort {
  run(cwd: string, command: string, args: readonly string[], options?: WorkspaceCommandOptions): Promise<WorkspaceCommandResult>;
  /** Runs `command` through the shell, as the project's set-up command is written. */
  runShell(cwd: string, command: string, options?: WorkspaceCommandOptions): Promise<WorkspaceCommandResult>;
}

export const IWorkspaceCommandPort = Symbol('IWorkspaceCommandPort');
