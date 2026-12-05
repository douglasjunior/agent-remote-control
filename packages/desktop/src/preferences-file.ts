import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { IPreferencesFile } from './preferences.js';


/** `preferences.json` in the user data folder, written through a temporary file so a crash never leaves half a file. */
export class JsonPreferencesFile implements IPreferencesFile {
  constructor(private readonly path: string) {}

  read(): string | undefined {
    try {
      return readFileSync(this.path, 'utf8');
    } catch {
      return undefined;
    }
  }

  write(text: string): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, text);
    renameSync(temporary, this.path);
  }
}
