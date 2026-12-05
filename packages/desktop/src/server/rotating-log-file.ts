import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

import { IOutputLogFile } from './server-output.js';


export class RotatingLogFile implements IOutputLogFile {
  constructor(private readonly path: string) {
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
    appendFileSync(this.path, text);
  }

  rotate(): void {
    renameSync(this.path, `${this.path}.1`);
  }
}
