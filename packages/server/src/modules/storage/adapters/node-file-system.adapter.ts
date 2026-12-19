import { Injectable, Logger } from '@nestjs/common';
import {
  accessSync,
  closeSync,
  constants,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs';
import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';

import type { IFileSystemPort, OwnerOnlyEntry } from '../ports/file-system.port.js';


@Injectable()
export class NodeFileSystemAdapter implements IFileSystemPort {
  private readonly logger = new Logger(NodeFileSystemAdapter.name);

  isInPath(binary: string): boolean {
    return this.resolveInPath(binary) !== null;
  }

  resolveInPath(binary: string): string | null {
    const dirs = (process.env.PATH ?? '').split(delimiter).filter(Boolean);
    const extensions =
      process.platform === 'win32'
        ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';')
        : [''];

    for (const dir of dirs) {
      for (const ext of extensions) {
        const candidate = join(dir, binary + ext);
        if (existsSync(candidate)) {
          return candidate;
        }
      }
    }

    return null;
  }

  isReadableFile(path: string): boolean {
    try {
      accessSync(path, constants.R_OK);
      return statSync(path).isFile();
    } catch (error) {
      if (!this.isNotFoundError(error)) {
        this.logger.debug(`is_readable_file_failed: ${path}`);
      }
      return false;
    }
  }

  async readText(filePath: string): Promise<string | null> {
    try {
      return await readFile(filePath, 'utf-8');
    } catch (error) {
      if (!this.isNotFoundError(error)) {
        this.logger.debug(`read_text_failed: ${filePath}`);
      }
      return null;
    }
  }

  readTextSync(filePath: string): string | null {
    try {
      return readFileSync(filePath, 'utf-8');
    } catch (error) {
      if (!this.isNotFoundError(error)) {
        this.logger.debug(`read_text_sync_failed: ${filePath}`);
      }
      return null;
    }
  }

  readFileStart(filePath: string, bytes: number): Uint8Array {
    try {
      const descriptor = openSync(filePath, 'r');
      try {
        const buffer = Buffer.alloc(bytes);
        return buffer.subarray(0, readSync(descriptor, buffer, 0, bytes, 0));
      } finally {
        closeSync(descriptor);
      }
    } catch (error) {
      if (!this.isNotFoundError(error)) {
        this.logger.debug(`read_file_start_failed: ${filePath}`);
      }
      return new Uint8Array();
    }
  }

  async writeExecutable(filePath: string, content: string): Promise<void> {
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, content);
    await chmod(filePath, 0o755);
  }

  async deleteFile(filePath: string): Promise<void> {
    await rm(filePath, { force: true });
  }

  async restrictToOwner(entries: readonly OwnerOnlyEntry[]): Promise<void> {
    if (process.platform === 'win32') {
      return;
    }

    for (const entry of entries) {
      const mode = entry.kind === 'directory' ? 0o700 : 0o600;
      try {
        if (entry.create && entry.kind === 'directory') {
          await mkdir(entry.path, { recursive: true, mode });
        } else if (entry.create) {
          await writeFile(entry.path, '', { flag: 'a', mode });
        }
        await chmod(entry.path, mode);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException | undefined)?.code;
        if (code === 'EPERM' || code === 'EROFS') {
          this.logger.warn(`[Owner Only Refused] ${entry.path} (${code})`);
        } else if (code !== 'ENOENT' || entry.create) {
          throw error;
        }
      }
    }
  }

  joinPath(...segments: string[]): string {
    return join(...segments);
  }

  private isNotFoundError(error: unknown): boolean {
    return (error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT';
  }
}
