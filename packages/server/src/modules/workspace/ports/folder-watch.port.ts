export type FolderWatchCallback = (changedFiles: readonly string[]) => void;

/** Watches specific files of a folder for changes and hashes their contents. */
export interface IFolderWatchPort {
  watch(folder: string, files: readonly string[], onChange: FolderWatchCallback, debounceMs?: number): () => void;
  fingerprint(folder: string, files: readonly string[]): Promise<string>;
}

export const IFolderWatchPort = Symbol('IFolderWatchPort');
