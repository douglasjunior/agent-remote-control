import type { UserShellProblem } from '@agent-remote-control/protocol/user-shell';

import type { CommandShell } from './user-shell-source.port.js';


export const IUserShellPort = Symbol('IUserShellPort');

/**
 * The environment of the user's terminal, for this process and every process it starts. An app opened from the
 * Finder, the Start menu or a Linux launcher inherits neither the terminal's variables nor the functions and aliases
 * its startup files define (version managers such as nvm are functions), and a CLI installed while the server runs is
 * on no `PATH` yet, so the server reads the user's shell again and keeps what it found.
 */
export interface IUserShellPort {
  /**
   * Reads the user's shell. The process `PATH` becomes the user's `PATH` first, then the process `PATH`, then
   * `~/.local/bin`, each folder once. A read that fails keeps the variables and the command shell already read. Calls
   * made while a read runs share it.
   */
  refresh(): Promise<void>;
  /** Resolves once the refresh in flight, if any, has ended; never rejects. A caller that needs what the read finds and did not ask for a refresh awaits it. */
  settled(): Promise<void>;
  /** Refreshes in the background unless a refresh ran in the last minute: an agent CLI was not found. */
  refreshStale(): void;
  /**
   * The environment of a program started from the user's terminal: the server's own variables, its merged `PATH`
   * among them and without those of what started it (`withoutLauncherVariables`), over what the user's shell exports,
   * without what the shell sets about itself.
   */
  environment(): NodeJS.ProcessEnv;
  /** The shell a command line runs in, with its functions and aliases; `null` for the platform's shell. */
  commandShell(): CommandShell | null;
  /**
   * Why command lines run without the user's functions and aliases; `null` when they run with them or the shell has
   * none. A failed read that keeps an earlier command shell keeps its problem too.
   */
  problem(): UserShellProblem | null;
  /** Calls `listener` after every read, failed or not; returns the unsubscribe function. */
  onRead(listener: () => void): () => void;
}
