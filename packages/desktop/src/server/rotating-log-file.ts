import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

import { IOutputLogFile } from './server-output.js';


/**
 * A log file that never throws: a log that cannot be written must not take the app down. It makes its folder again when
 * something removed it, and rotates itself when `maxBytes` is set.
 */
export class RotatingLogFile implements IOutputLogFile {
  constructor(private readonly path: string, private readonly maxBytes?: number) {
    mkdirSync(dirname(path), { recursive: true });
  }

  size(): number {
    try {
      return statSync(this.path).size;
    } catch {
      return 0;
    }
  }

  append(text: string): void {
    try {
      if (this.maxBytes !== undefined && this.size() + text.length > this.maxBytes) {
        this.rotate();
      }
      mkdirSync(dirname(this.path), { recursive: true });
      appendFileSync(this.path, text);
    } catch {
      // Nowhere else to report it.
    }
  }

  rotate(): void {
    renameSync(this.path, `${this.path}.1`);
  }
}
