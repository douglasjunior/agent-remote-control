import { messageOf } from '@agent-remote-control/protocol/server-message';
import type { SpeechPart } from '@agent-remote-control/protocol/speech';
import { Inject, Injectable } from '@nestjs/common';

import { SpeechSetupError } from '../models/speech-setup.error.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechPartsService } from './speech-parts.service.js';


/** A part the run will install: its download size and the `.part` file that may already hold some of it. */
export type SpeechDownload = { readonly part: SpeechPart; readonly bytes: number; readonly downloadPath: string };

const MARGIN_BYTES = 100 * 1024 * 1024;
/** Archives take room twice: the download and what is unpacked from it. */
const ARCHIVE_PARTS: ReadonlySet<SpeechPart> = new Set(['tools', 'encoder', 'cuda']);
const MODEL_PARTS: ReadonlySet<SpeechPart> = new Set(['model', 'encoder']);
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
    const directories = {
      speech: this.parts.speechDirectory(),
      models: this.parts.modelsDirectory(),
    };
    await this.files.ensureDirectory(directories.speech);
    await this.files.ensureDirectory(directories.models);
    const neededByVolume = new Map<string, { directory: string; bytes: number }>();
    for (const item of downloads) {
      const directory = MODEL_PARTS.has(item.part) ? directories.models : directories.speech;
      const have = Math.min(item.bytes, await this.files.size(item.downloadPath));
      const bytes = item.bytes - have + (ARCHIVE_PARTS.has(item.part) ? item.bytes : 0);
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
