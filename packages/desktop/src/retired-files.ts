import { join } from 'node:path';


/** What earlier versions of the app kept in the user data folder and nothing reads: the Corepack cache of a bundled pnpm. */
const RETIRED_ENTRIES = ['corepack'];

/**
 * Deletes the retired entries of the user data folder; `remove` ignores one that is not there. An entry that cannot be
 * deleted now (a file another program holds open) stays until a later launch, since nothing reads it.
 */
export function removeRetiredFiles(userDataDir: string, remove: (path: string) => void): void {
  for (const entry of RETIRED_ENTRIES) {
    try {
      remove(join(userDataDir, entry));
    } catch {
      // Retried at the next launch.
    }
  }
}
