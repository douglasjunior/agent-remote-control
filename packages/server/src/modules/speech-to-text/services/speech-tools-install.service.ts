import { messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import type { SpeechPartInstaller } from '../models/speech-install.model.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechArchiveService } from './speech-archive.service.js';
import { SpeechCatalogService } from './speech-catalog.service.js';
import { SpeechPartsService } from './speech-parts.service.js';
import { SpeechToolsLockService } from './speech-tools-lock.service.js';


/** The `tools` part: the archive of this system, whose `bin/` replaces `DATA_DIR/speech/bin` as a whole. */
@Injectable()
export class SpeechToolsInstallService implements SpeechPartInstaller {
  readonly unpacks = true;

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly catalog: SpeechCatalogService,
    private readonly archives: SpeechArchiveService,
    private readonly lock: SpeechToolsLockService,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
  ) {}

  downloadPath(): string {
    return this.archives.downloadPath(this.catalog.toolsArchive()!);
  }

  directory(): string {
    return this.parts.speechDirectory();
  }

  async install(_model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    await this.archives.download(this.catalog.toolsArchive()!, signal, onFraction);
    await this.lock.assertUnlocked(signal);
    await this.archives.unpackInto(this.downloadPath(), this.parts.speechDirectory(), '.unpack', signal, async (unpacked) => {
      await this.lock.assertUnlocked(signal);
      await this.archives.replace(this.fileSystem.joinPath(unpacked, 'bin'), this.parts.binDirectory());
    });
    if (!this.files.exists(this.parts.installedExecutable('whisper-cli')) || !this.files.exists(this.parts.installedExecutable('ffmpeg'))) {
      throw new SpeechSetupError(messageOf('speech.toolsIncomplete'));
    }
  }
}
