import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { IFileFingerprintPort } from '../ports/file-fingerprint.port.js';


@Injectable()
export class NodeFileFingerprintAdapter implements IFileFingerprintPort {
  async fingerprint(folder: string, files: readonly string[]): Promise<string> {
    const hash = createHash('sha256');
    for (const file of [...files].sort()) {
      try {
        const content = await readFile(join(folder, file));
        hash.update(file).update('\0').update(content).update('\0');
      } catch {
        // Missing or unreadable files are omitted from the fingerprint.
      }
    }
    return hash.digest('hex');
  }
}
