import { messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { SpeechSetupError } from '../models/speech-setup.error.js';
import { ISpeechDownloaderPort } from '../ports/speech-downloader.port.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';


@Injectable()
export class SpeechDownloadService {
  constructor(
    @Inject(ISpeechDownloaderPort) private readonly downloader: ISpeechDownloaderPort,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
  ) {}

  /** Downloads `url` to `partPath`, resuming what it holds, and deletes it when its SHA-256 is not `checksum`. */
  async fetchVerified(
    url: string,
    checksum: string,
    partPath: string,
    signal: AbortSignal,
    onFraction: (fraction: number) => void,
  ): Promise<void> {
    await this.downloader.download(url, partPath, {
      signal,
      onProgress: (received, total) => onFraction(total > 0 ? received / total : 0),
    });
    if (await this.files.sha256(partPath, signal) !== checksum) {
      await this.files.remove(partPath);
      throw new SpeechSetupError(messageOf('speech.checksumMismatch'));
    }
  }
}
