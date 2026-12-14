/** Hashes the contents of files of a folder, so a later read tells whether any of them changed. */
export interface IFileFingerprintPort {
  /** A hash of the names and contents of `files` in `folder`; a missing or unreadable file is left out. */
  fingerprint(folder: string, files: readonly string[]): Promise<string>;
}

export const IFileFingerprintPort = Symbol('IFileFingerprintPort');
