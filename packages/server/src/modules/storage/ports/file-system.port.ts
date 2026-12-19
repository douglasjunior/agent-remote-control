export type OwnerOnlyEntry = {
  readonly path: string;
  readonly kind: 'directory' | 'file';
  /** Created (a directory with its parents, a file empty) when missing; otherwise only an existing one is tightened. */
  readonly create: boolean;
};

export interface IFileSystemPort {
  isInPath(binary: string): boolean;
  resolveInPath(binary: string): string | null;
  isReadableFile(path: string): boolean;
  readText(filePath: string): Promise<string | null>;
  /** Synchronous, for the resolution of an agent's CLI, which its callers need without waiting. */
  readTextSync(filePath: string): string | null;
  /** The first `bytes` bytes of a file, or none when it cannot be read. */
  readFileStart(filePath: string, bytes: number): Uint8Array;
  writeExecutable(filePath: string, content: string): Promise<void>;
  deleteFile(filePath: string): Promise<void>;
  /** Directories to 0700, files to 0600, in order; on Windows nothing. `EPERM` and `EROFS` log a warning and go on. */
  restrictToOwner(entries: readonly OwnerOnlyEntry[]): Promise<void>;
  joinPath(...segments: string[]): string;
}

export const IFileSystemPort = Symbol('IFileSystemPort');
