export type FolderEntriesHandlers = { readonly onChange: () => void; readonly onLost: () => void };

/** Watches the entries of a folder and hashes the contents of files. */
export interface IFolderWatchPort {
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
