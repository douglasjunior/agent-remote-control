export type FolderWatchCallback = (changedFiles: readonly string[]) => void;

export type FolderEntriesHandlers = { readonly onChange: () => void; readonly onLost: () => void };

/** Watches a folder for changes and hashes the contents of its files. */
export interface IFolderWatchPort {
  /** Hears changes of the named `files` of `folder`. Answers how to stop the watch, or `null` when `folder` cannot be watched. */
  watch(folder: string, files: readonly string[], onChange: FolderWatchCallback, debounceMs?: number): (() => void) | null;
  /**
   * Hears an entry of `folder` itself appear, go away or be renamed, not what happens inside its subfolders; a folder
   * made again at the same path is followed. When `folder` stops being a directory or can no longer be watched, the
   * watch ends and `onLost` is called once. Answers how to stop the watch, or `null` when `folder` is not a directory
   * that can be watched.
   */
  watchEntries(folder: string, handlers: FolderEntriesHandlers, debounceMs?: number): (() => void) | null;
  fingerprint(folder: string, files: readonly string[]): Promise<string>;
}

export const IFolderWatchPort = Symbol('IFolderWatchPort');
