import type { UserShellProblem } from '@agent-remote-control/protocol/user-shell';


export const IUserShellSourcePort = Symbol('IUserShellSourcePort');

/** The user's shell and the file of its functions and aliases, which it loads before a command line. */
export type CommandShell = {
  readonly path: string;
  readonly snapshot: string;
};

export type UserShellRead = {
  /** What the shell exports once its startup files ran; on Windows the `PATH` of the registry. `null` when the read failed. */
  readonly variables: Readonly<Record<string, string>> | null;
  /** `null` where command lines run in the platform's shell: Windows, a shell whose functions cannot be loaded, a failed read. */
  readonly commandShell: CommandShell | null;
  readonly problem: UserShellProblem | null;
};

/** Where the environment of the user's terminal is read from: the login shell, or the registry on Windows. */
export interface IUserShellSourcePort {
  /** Windows compares folders case-insensitively and separates them with `;`. */
  readonly windows: boolean;
  /** Never rejects. */
  read(): Promise<UserShellRead>;
}
