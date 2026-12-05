import type { ISpeechFilesPort } from '../ports/speech-files.port.js';


/** A disk of paths in memory: a path exists when it is in `present`, and each file has the checksum a spec gives it. */
export class StubSpeechFiles implements ISpeechFilesPort {
  readonly present = new Set<string>();
  readonly sha256s = new Map<string, string>();
  readonly removed: string[] = [];
  readonly renames: { from: string; to: string }[] = [];
  readonly directories: string[] = [];
  readonly written: { path: string; content: Uint8Array }[] = [];
  readonly moves: { from: string; to: string }[] = [];
  /** Size of a path that holds a part file, for `size`; `1` for any other path that exists. */
  readonly sizes = new Map<string, number>();
  /** Volume by folder; folders not listed share volume `1`. */
  readonly volumes = new Map<string, string>();
  /** Free bytes by folder; folders not listed have `free`. */
  readonly frees = new Map<string, number>();
  free = Number.MAX_SAFE_INTEGER;
  /** Makes a rename reject when it returns an error for the move. */
  renameFailure?: (from: string, to: string) => Error | undefined;

  exists(path: string): boolean {
    return this.present.has(path);
  }

  async size(path: string): Promise<number> {
    return this.sizes.get(path) ?? (this.present.has(path) ? 1 : 0);
  }

  async ensureDirectory(path: string): Promise<void> {
    this.directories.push(path);
  }

  async rename(from: string, to: string): Promise<void> {
    const failure = this.renameFailure?.(from, to);
    if (failure) {
      throw failure;
    }
    this.renames.push({ from, to });
    this.present.delete(from);
    this.present.add(to);
  }

  async remove(path: string): Promise<void> {
    this.removed.push(path);
    this.present.delete(path);
  }

  async freeBytes(directory: string): Promise<number> {
    return this.frees.get(directory) ?? this.free;
  }

  async volumeOf(path: string): Promise<string> {
    return this.volumes.get(path) ?? '1';
  }

  async writeFile(path: string, content: Uint8Array): Promise<void> {
    this.written.push({ path, content });
    this.present.add(path);
  }

  async moveContents(from: string, to: string): Promise<void> {
    this.moves.push({ from, to });
  }

  async sha256(path: string): Promise<string> {
    return this.sha256s.get(path) ?? '';
  }
}
