/**
 * @typedef {object} ProcessTreeHost
 * @property {NodeJS.Platform} platform
 * @property {(pid: number, signal: NodeJS.Signals) => void} kill
 * @property {(args: string[]) => void} taskkill Runs `taskkill` with the arguments and returns when it ends.
 */

/**
 * Ends a process and everything it started. On macOS and Linux the process leads a process group (it was spawned
 * `detached`), which a negative pid reaches. On Windows `taskkill /T` walks the tree from a live parent, which is what
 * leaves nothing behind when the parent is the `cmd.exe` that runs `pnpm.cmd`. A tree that is already gone (`ESRCH`)
 * is not an error; any other failure is thrown.
 *
 * @param {number} pid
 * @param {ProcessTreeHost} host
 * @param {NodeJS.Signals} [signal]
 */
export function killProcessTree(pid, host, signal = 'SIGTERM') {
  try {
    if (host.platform === 'win32') {
      host.taskkill(['/PID', String(pid), '/T', '/F']);
    } else {
      host.kill(-pid, signal);
    }
  } catch (error) {
    if (error?.code !== 'ESRCH') throw error;
    // The tree is already gone.
  }
}
