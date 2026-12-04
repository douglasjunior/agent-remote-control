import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { watch, type FSWatcher } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { FolderWatchCallback, IFolderWatchPort } from '../ports/folder-watch.port.js';


const DEFAULT_DEBOUNCE_MS = 500;

@Injectable()
export class NodeFolderWatchAdapter implements IFolderWatchPort {
  private readonly logger = new Logger(NodeFolderWatchAdapter.name);

  watch(folder: string, files: readonly string[], onChange: FolderWatchCallback, debounceMs = DEFAULT_DEBOUNCE_MS): () => void {
    const targetSet = new Set(files);
    const pending = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closed = false;
    let watcher: FSWatcher;

    try {
      watcher = watch(folder, { persistent: false }, (_eventType, filename) => {
        if (closed) {
          return;
        }
        if (filename === null || filename === undefined) {
          for (const file of files) {
            pending.add(file);
          }
        } else {
          const name = String(filename);
          if (!targetSet.has(name)) {
            return;
          }
          pending.add(name);
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          const changed = [...pending];
          pending.clear();
          onChange(changed);
        }, debounceMs);
        timer.unref();
      });
    } catch (error) {
      this.logger.warn(`folder_watch_failed: ${folder}: ${error instanceof Error ? error.message : String(error)}`);
      return () => undefined;
    }

    const stop = () => {
      if (closed) {
        return;
      }
      closed = true;
      clearTimeout(timer);
      pending.clear();
      watcher.close();
    };

    watcher.on('error', (error: unknown) => {
      this.logger.warn(`folder_watch_error: ${folder}: ${error instanceof Error ? error.message : String(error)}`);
      stop();
    });

    return stop;
  }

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
