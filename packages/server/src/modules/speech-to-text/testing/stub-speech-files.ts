import type { ISpeechFilesPort } from '../ports/speech-files.port.js';


/** A disk of paths in memory: a path exists when it is in `present`, and each file has the checksum a spec gives it. */
export class StubSpeechFiles implements ISpeechFilesPort {
  readonly present = new Set<string>();
  readonly sha256s = new Map<string, string>();
  readonly removed: string[] = [];
  readonly renames: { from: string; to: string }[] = [];
  readonly directories: string[] = [];
  free = Number.MAX_SAFE_INTEGER;

  exists(path: string): boolean {
    return this.present.has(path);
  }

  async size(path: string): Promise<number> {
    return this.present.has(path) ? 1 : 0;
  }

  async ensureDirectory(path: string): Promise<void> {
    this.directories.push(path);
  }

  async rename(from: string, to: string): Promise<void> {
    this.renames.push({ from, to });
    this.present.delete(from);
    this.present.add(to);
  }

  async remove(path: string): Promise<void> {
    this.removed.push(path);
    this.present.delete(path);
  }

  async freeBytes(): Promise<number> {
    return this.free;
  }

  async sha256(path: string): Promise<string> {
    return this.sha256s.get(path) ?? '';
  }
}
