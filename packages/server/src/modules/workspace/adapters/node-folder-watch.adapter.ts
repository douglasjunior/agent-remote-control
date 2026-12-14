import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { statSync, watch, type FSWatcher } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { FolderEntriesHandlers, FolderWatchCallback, IFolderWatchPort } from '../ports/folder-watch.port.js';


const DEFAULT_DEBOUNCE_MS = 500;

@Injectable()
export class NodeFolderWatchAdapter implements IFolderWatchPort {
  private readonly logger = new Logger(NodeFolderWatchAdapter.name);

  watch(folder: string, files: readonly string[], onChange: FolderWatchCallback, debounceMs = DEFAULT_DEBOUNCE_MS): () => void {
    const targets = new Set(files);
    const pending = new Set<string>();
    const watching = this.observe(folder, debounceMs, (filename) => {
      if (filename === null) {
        files.forEach(file => pending.add(file));
        return true;
      }
      if (!targets.has(filename)) {
        return false;
      }
      pending.add(filename);
      return true;
    }, () => {
      const changed = [...pending];
      pending.clear();
      onChange(changed);
    });
    return watching === null ? () => undefined : () => watching.stop();
  }

  watchEntries(folder: string, { onChange, onLost }: FolderEntriesHandlers, debounceMs = DEFAULT_DEBOUNCE_MS): (() => void) | null {
    let identity: number;
    try {
      const current = statSync(folder);
      if (!current.isDirectory()) {
        this.logger.warn(`folder_watch_failed: ${folder}: not a directory`);
        return null;
      }
      identity = current.ino;
    } catch (error) {
      this.logger.warn(`folder_watch_failed: ${folder}: ${errorText(error)}`);
      return null;
    }
    const watching = this.observe(folder, debounceMs, () => true, () => {
      void this.sameFolder(folder, identity).then((same) => {
        if (!watching?.open) {
          return;
        }
        if (same) {
          onChange();
          return;
        }
        watching.stop();
        onLost();
      });
    }, onLost);
    return watching === null ? null : () => watching.stop();
  }

  /**
   * Watches `folder` and calls `settle` once events stop arriving for `debounceMs`, counting only the events `accept`
   * takes (`null` when the platform does not name the entry). A watcher error ends the watch and calls `onError`. The
   * watch is over, for every caller alike, once `open` is `false`. `null` when the folder cannot be watched.
   */
  private observe(
    folder: string,
    debounceMs: number,
    accept: (filename: string | null) => boolean,
    settle: () => void,
    onError?: () => void,
  ): { readonly open: boolean; stop(): void } | null {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let open = true;
    let watcher: FSWatcher;

    try {
      watcher = watch(folder, { persistent: false }, (_eventType, filename) => {
        if (!open || !accept(filename === null || filename === undefined ? null : String(filename))) {
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(settle, debounceMs);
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

    return {
      get open() {
        return open;
      },
      stop,
    };
  }

  private async sameFolder(folder: string, identity: number): Promise<boolean> {
    try {
      const current = await stat(folder);
      return current.isDirectory() && current.ino === identity;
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
