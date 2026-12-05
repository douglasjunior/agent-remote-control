import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import type { IAutostartFiles } from './login-item.js';


export class NodeAutostartFiles implements IAutostartFiles {
  write(path: string, text: string): void {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }

  remove(path: string): void {
    rmSync(path, { force: true });
  }
}
