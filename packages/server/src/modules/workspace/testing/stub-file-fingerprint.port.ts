import type { IFileFingerprintPort } from '../ports/file-fingerprint.port.js';


export class StubFileFingerprintPort implements IFileFingerprintPort {
  readonly byFolder = new Map<string, string>();
  defaultFingerprint = 'fp-initial';

  async fingerprint(folder: string): Promise<string> {
    return this.byFolder.get(folder) ?? this.defaultFingerprint;
  }
}
