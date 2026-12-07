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
  joinPath(...segments: string[]): string;
}

export const IFileSystemPort = Symbol('IFileSystemPort');
