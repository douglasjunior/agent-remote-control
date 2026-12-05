/** The disk operations of the speech setup. */
export interface ISpeechFilesPort {
  exists(path: string): boolean;
  /** Size in bytes; `0` for a missing file. */
  size(path: string): Promise<number>;
  ensureDirectory(path: string): Promise<void>;
  /** Moves a file or folder; the destination must not exist. */
  rename(from: string, to: string): Promise<void>;
  /** Deletes a file or a folder with its content; a missing path is not an error. */
  remove(path: string): Promise<void>;
  /** Bytes free for the current user on the disk that holds the folder. */
  freeBytes(directory: string): Promise<number>;
  /** Identifies the volume that holds the path, so folders on one disk share one free-space check. */
  volumeOf(path: string): Promise<string>;
  /** SHA-256 of the file, in lowercase hexadecimal; rejects when the signal aborts. */
  sha256(path: string, signal: AbortSignal): Promise<string>;
  writeFile(path: string, content: Uint8Array): Promise<void>;
  /** Moves every entry of `from` into `to`, replacing entries of the same name. */
  moveContents(from: string, to: string): Promise<void>;
}

export const ISpeechFilesPort = Symbol('ISpeechFilesPort');
