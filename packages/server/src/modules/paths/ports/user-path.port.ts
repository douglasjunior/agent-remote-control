export const IUserPathPort = Symbol('IUserPathPort');

/**
 * The `PATH` of this process and of every process it starts. An app opened from the Finder, the Start menu or a Linux
 * launcher does not inherit the terminal's `PATH`, and a CLI installed while the server runs is on neither, so the
 * server reads the user's `PATH` again and merges it in.
 */
export interface IUserPathPort {
  /**
   * Puts the pinned folders (`ARC_TOOLCHAIN_DIR/bin`, plus `ARC_TOOLCHAIN_DIR/git/cmd` on Windows) first, then the user's current `PATH`, then
   * the process `PATH`, then `~/.local/bin` on macOS and Linux, each folder once. A read that fails or times out keeps the folders already there. Calls made
   * while a read runs share it.
   */
  refresh(): Promise<void>;
  /** Refreshes in the background unless a refresh ran in the last minute: an agent CLI was not found. */
  refreshStale(): void;
}
