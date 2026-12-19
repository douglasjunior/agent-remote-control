import type { IFileSystemPort, OwnerOnlyEntry } from '../ports/file-system.port.js';


/** Backed by state where specs observe or steer the adapters: binaries in PATH, readable files, deleted files and read text. */
export class StubFileSystem implements IFileSystemPort {
  readonly binaries = new Map<string, string>();
  readonly readableFiles = new Set<string>();
  readonly deletedFiles: string[] = [];
  /** Decides readability for paths a spec cannot list, such as ones under the module's install directory. */
  isReadable?: (path: string) => boolean;
  /** What `readText` returns for every path. */
  text: string | null = null;
  /** The paths `readText` was asked for, in order. */
  readonly reads: string[] = [];

  addBinary(binary: string, path = `/usr/bin/${binary}`): this {
    this.binaries.set(binary, path);
    return this;
  }

  isInPath(binary: string): boolean {
    return this.binaries.has(binary);
  }

  resolveInPath(binary: string): string | null {
    return this.binaries.get(binary) ?? null;
  }

  isReadableFile(path: string): boolean {
    return this.readableFiles.has(path) || (this.isReadable?.(path) ?? false);
  }

  async readText(filePath: string): Promise<string | null> {
    this.reads.push(filePath);
    return this.text;
  }

  /** What `readTextSync` returns, by path. */
  readonly texts = new Map<string, string>();
  /** What `readFileStart` returns, by path; a path not listed reads as an empty file. */
  readonly fileStarts = new Map<string, Uint8Array>();

  readTextSync(filePath: string): string | null {
    return this.texts.get(filePath) ?? null;
  }

  readFileStart(filePath: string, bytes: number): Uint8Array {
    return (this.fileStarts.get(filePath) ?? new Uint8Array()).subarray(0, bytes);
  }

  readonly executables = new Map<string, string>();

  async writeExecutable(filePath: string, content: string): Promise<void> {
    this.executables.set(filePath, content);
  }

  async deleteFile(filePath: string): Promise<void> {
    this.deletedFiles.push(filePath);
  }

  /** The entries of each `restrictToOwner` call, in order. */
  readonly restricted: OwnerOnlyEntry[][] = [];

  async restrictToOwner(entries: readonly OwnerOnlyEntry[]): Promise<void> {
    this.restricted.push([...entries]);
  }

  joinPath(...segments: string[]): string {
    return segments.join('/');
  }
}
