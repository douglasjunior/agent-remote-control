import { messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import type { SpeechDownload } from '../models/speech-install.model.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechPartsService } from './speech-parts.service.js';


const MARGIN_BYTES = 100 * 1024 * 1024;
const megabytes = (bytes: number) => Math.ceil(bytes / (1024 * 1024));

@Injectable()
export class SpeechDiskSpaceService {
  constructor(
    private readonly parts: SpeechPartsService,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
  ) {}

  /**
   * Rejects with a `SpeechSetupError` unless each volume the files go to has room for what is still to download and
   * unpack, plus a margin. Creates the speech and models folders, whose volumes it measures.
   */
  async ensureRoom(downloads: readonly SpeechDownload[]): Promise<void> {
    await this.files.ensureDirectory(this.parts.speechDirectory());
    await this.files.ensureDirectory(this.parts.modelsDirectory());
    const neededByVolume = new Map<string, { directory: string; bytes: number }>();
    for (const { bytes: size, downloadPath, directory, unpacked } of downloads) {
      const have = Math.min(size, await this.files.size(downloadPath));
      const bytes = size - have + (unpacked ? size : 0);
      const volume = await this.files.volumeOf(directory);
      neededByVolume.set(volume, { directory, bytes: (neededByVolume.get(volume)?.bytes ?? MARGIN_BYTES) + bytes });
    }
    for (const { directory, bytes } of neededByVolume.values()) {
      if (await this.files.freeBytes(directory) < bytes) {
        throw new SpeechSetupError(messageOf('speech.noDiskSpace', { megabytes: megabytes(bytes) }));
      }
    }
  }
}
