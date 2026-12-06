import { join } from 'node:path';


export interface ICorepackHomeFileSystem {
  exists(path: string): boolean;
  copyDirectory(from: string, to: string): void;
}

/**
 * The cache Corepack reads pnpm from. The shipped one sits in the installation, which can be read-only (the Microsoft
 * Store package), so the first launch copies it to the user's data folder and Corepack works there.
 * Returns the folder to set as `COREPACK_HOME`.
 */
export function prepareCorepackHome(toolchainDir: string, userDataDir: string, files: ICorepackHomeFileSystem): string {
  const home = join(userDataDir, 'corepack');
  const shipped = join(toolchainDir, 'corepack');
  if (!files.exists(home) && files.exists(shipped)) {
    files.copyDirectory(shipped, home);
  }
  return home;
}
