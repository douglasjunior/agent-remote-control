import type { ChildProcess } from 'node:child_process';


export type ChildProcessRegistration = {
  /** The child leads a process group of its own (`detached` on POSIX), so a signal to the group reaches everything it started. */
  readonly leadsGroup?: boolean;
};

/**
 * The children the server started and has not seen close. The server owns them: when the application shuts down, or
 * when the process exits, the ones still running are ended with every process they started.
 */
export interface IChildProcessRegistryPort {
  /** Tracks the child until it closes. */
  register(child: ChildProcess, registration?: ChildProcessRegistration): void;
  /**
   * Ends a registered child and the whole tree under it: `SIGTERM`, then `SIGKILL` to whatever is still running once
   * the grace period passes (`taskkill /T /F` on Windows). Resolves once the child closed and every descendant is gone,
   * or a second grace period after the kill. A child that is not registered, already closed or never started resolves at once.
   */
  terminate(child: ChildProcess): Promise<void>;
}

export const IChildProcessRegistryPort = Symbol('IChildProcessRegistryPort');
