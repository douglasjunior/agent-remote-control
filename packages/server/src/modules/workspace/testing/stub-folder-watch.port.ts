import type { FolderWatchCallback, IFolderWatchPort } from '../ports/folder-watch.port.js';


export type RecordedFolderWatch = {
  readonly folder: string;
  readonly files: readonly string[];
  readonly onChange: FolderWatchCallback;
  closed: boolean;
};

export class StubFolderWatchPort implements IFolderWatchPort {
  readonly watchers: RecordedFolderWatch[] = [];
  readonly fingerprints = new Map<string, string>();
  defaultFingerprint = 'fp-initial';

  watch(folder: string, files: readonly string[], onChange: FolderWatchCallback): () => void {
    const entry: RecordedFolderWatch = { folder, files, onChange, closed: false };
    this.watchers.push(entry);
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
}
