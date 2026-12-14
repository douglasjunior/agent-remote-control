import type { FolderEntriesHandlers, FolderWatchCallback, IFolderWatchPort } from '../ports/folder-watch.port.js';


export type RecordedFolderWatch = {
  readonly folder: string;
  readonly files: readonly string[];
  readonly onChange: FolderWatchCallback;
  closed: boolean;
};

export type RecordedEntriesWatch = {
  readonly folder: string;
  readonly handlers: FolderEntriesHandlers;
  closed: boolean;
};

export class StubFolderWatchPort implements IFolderWatchPort {
  readonly watchers: RecordedFolderWatch[] = [];
  readonly entryWatchers: RecordedEntriesWatch[] = [];
  /** Folders whose entries cannot be watched, as a missing folder or a file cannot. */
  readonly unwatchable = new Set<string>();
  readonly fingerprints = new Map<string, string>();
  defaultFingerprint = 'fp-initial';

  watch(folder: string, files: readonly string[], onChange: FolderWatchCallback): () => void {
    const entry: RecordedFolderWatch = { folder, files, onChange, closed: false };
    this.watchers.push(entry);
    return () => {
      entry.closed = true;
    };
  }

  watchEntries(folder: string, handlers: FolderEntriesHandlers): (() => void) | null {
    if (this.unwatchable.has(folder)) {
      return null;
    }
    const entry: RecordedEntriesWatch = { folder, handlers, closed: false };
    this.entryWatchers.push(entry);
    return () => {
      entry.closed = true;
    };
  }

  async fingerprint(folder: string): Promise<string> {
    return this.fingerprints.get(folder) ?? this.defaultFingerprint;
  }

  trigger(folder: string, changedFiles: readonly string[] = ['package.json']): void {
    for (const watcher of this.watchers) {
      if (!watcher.closed && watcher.folder === folder) {
        watcher.onChange(changedFiles);
      }
    }
  }

  triggerEntries(folder: string): void {
    this.openEntryWatchers(folder).forEach(watcher => watcher.handlers.onChange());
  }

  /** Ends the open watches of `folder` as a lost folder ends them. */
  loseEntries(folder: string): void {
    for (const watcher of this.openEntryWatchers(folder)) {
      watcher.closed = true;
      watcher.handlers.onLost();
    }
  }

  private openEntryWatchers(folder: string): RecordedEntriesWatch[] {
    return this.entryWatchers.filter(watcher => !watcher.closed && watcher.folder === folder);
  }
}
