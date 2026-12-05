import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ISpeechFilesPort } from '../ports/speech-files.port.js';


@Injectable()
export class NodeSpeechFilesAdapter implements ISpeechFilesPort {
  exists(path: string): boolean {
    return existsSync(path);
  }

  async size(path: string): Promise<number> {
    try {
      return (await stat(path)).size;
    } catch {
      return 0;
    }
  }

  async ensureDirectory(path: string): Promise<void> {
    await mkdir(path, { recursive: true });
  }

  async rename(from: string, to: string): Promise<void> {
    await rename(from, to);
  }

  async remove(path: string): Promise<void> {
    await rm(path, { recursive: true, force: true });
  }

  async freeBytes(directory: string): Promise<number> {
    const { bavail, bsize } = await statfs(directory);
    return bavail * bsize;
  }

  async volumeOf(path: string): Promise<string> {
    return String((await stat(path)).dev);
  }

  async writeFile(path: string, content: Uint8Array): Promise<void> {
    await writeFile(path, content);
  }

  async moveContents(from: string, to: string): Promise<void> {
    await mkdir(to, { recursive: true });
    for (const name of await readdir(from)) {
      await rename(join(from, name), join(to, name));
    }
  }

  async sha256(path: string, signal: AbortSignal): Promise<string> {
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path, { signal })) {
      hash.update(chunk as Buffer);
    }
    return hash.digest('hex');
  }
}
