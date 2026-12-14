import type { FolderEntriesHandlers, IFolderWatchPort } from '../ports/folder-watch.port.js';


export type RecordedEntriesWatch = {
  readonly folder: string;
  readonly handlers: FolderEntriesHandlers;
  closed: boolean;
};

export class StubFolderWatchPort implements IFolderWatchPort {
  readonly entryWatchers: RecordedEntriesWatch[] = [];
  /** Folders whose entries cannot be watched, as a missing folder or a file cannot. */
  readonly unwatchable = new Set<string>();
  readonly fingerprints = new Map<string, string>();
  defaultFingerprint = 'fp-initial';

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
