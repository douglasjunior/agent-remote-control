import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { statSync, watch, type FSWatcher } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { FolderEntriesHandlers, FolderWatchCallback, IFolderWatchPort } from '../ports/folder-watch.port.js';


const DEFAULT_DEBOUNCE_MS = 500;

type Watching = { stop(): void };

@Injectable()
export class NodeFolderWatchAdapter implements IFolderWatchPort {
  private readonly logger = new Logger(NodeFolderWatchAdapter.name);

  watch(folder: string, files: readonly string[], onChange: FolderWatchCallback, debounceMs = DEFAULT_DEBOUNCE_MS): (() => void) | null {
    const targets = new Set(files);
    const watching = this.observe(folder, debounceMs, filename => filename === null || targets.has(filename), (names) => {
      onChange(names.includes(null) ? [...files] : [...new Set(names.filter(name => name !== null))]);
    });
    return watching === null ? null : () => watching.stop();
  }

  watchEntries(folder: string, { onChange, onLost }: FolderEntriesHandlers, debounceMs = DEFAULT_DEBOUNCE_MS): (() => void) | null {
    try {
      if (!statSync(folder).isDirectory()) {
        this.logger.warn(`folder_watch_failed: ${folder}: not a directory`);
        return null;
      }
    } catch (error) {
      this.logger.warn(`folder_watch_failed: ${folder}: ${errorText(error)}`);
      return null;
    }
    let ended = false;
    let watching: Watching | null = null;
    const lose = () => {
      ended = true;
      onLost();
    };
    // A folder deleted and made again may get the inode of the one it replaced, whose watch no longer hears anything,
    // so every burst renews the watch on the folder the path holds now instead of telling the two apart.
    const arm = (): boolean => {
      const current: Watching | null = this.observe(folder, debounceMs, () => true, () => {
        void this.isDirectory(folder).then((directory) => {
          if (ended || current !== watching) {
            return;
          }
          watching?.stop();
          if (directory && arm()) {
            onChange();
            return;
          }
          lose();
        });
      }, lose);
      watching = current;
      return current !== null;
    };
    if (!arm()) {
      return null;
    }
    return () => {
      ended = true;
      watching?.stop();
    };
  }

  /**
   * Watches `folder` and calls `settle` with the names `accept` took (`null` when the platform does not name the entry)
   * once events stop arriving for `debounceMs`. A watcher error ends the watch and calls `onError`. `null` when the
   * folder cannot be watched.
   */
  private observe(
    folder: string,
    debounceMs: number,
    accept: (filename: string | null) => boolean,
    settle: (names: readonly (string | null)[]) => void,
    onError?: () => void,
  ): Watching | null {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let names: (string | null)[] = [];
    let open = true;
    let watcher: FSWatcher;

    try {
      watcher = watch(folder, { persistent: false }, (_eventType, filename) => {
        const name = filename === null || filename === undefined ? null : String(filename);
        if (!open || !accept(name)) {
          return;
        }
        names.push(name);
        clearTimeout(timer);
        timer = setTimeout(() => {
          const settled = names;
          names = [];
          settle(settled);
        }, debounceMs);
        timer.unref();
      });
    } catch (error) {
      this.logger.warn(`folder_watch_failed: ${folder}: ${errorText(error)}`);
      return null;
    }

    const stop = () => {
      if (!open) {
        return;
      }
      open = false;
      clearTimeout(timer);
      watcher.close();
    };

    watcher.on('error', (error: unknown) => {
      this.logger.warn(`folder_watch_error: ${folder}: ${errorText(error)}`);
      stop();
      onError?.();
    });

    return { stop };
  }

  private async isDirectory(folder: string): Promise<boolean> {
    try {
      return (await stat(folder)).isDirectory();
    } catch {
      return false;
    }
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

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
