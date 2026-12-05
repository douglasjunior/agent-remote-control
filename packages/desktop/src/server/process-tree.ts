export interface IProcessTreeHost {
  platform: NodeJS.Platform;
  kill(pid: number, signal: NodeJS.Signals): void;
  /** Runs `taskkill` with the arguments and resolves when it ends. */
  taskkill(args: string[]): Promise<void>;
}

/**
 * Ends a process and everything it started. On macOS and Linux the server leads a process group, which a negative pid
 * reaches. On Windows `taskkill /T` walks the tree from a live parent, so it must run while the process is still alive.
 */
export async function killProcessTree(pid: number, host: IProcessTreeHost): Promise<void> {
  if (host.platform === 'win32') {
    await host.taskkill(['/PID', String(pid), '/T', '/F']).catch(() => undefined);
    return;
  }
  try {
    host.kill(-pid, 'SIGKILL');
  } catch {
    // The group is already gone.
  }
}
