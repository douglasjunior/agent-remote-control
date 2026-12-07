import { Inject, Injectable } from '@nestjs/common';
import { basename } from 'node:path';

import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { encoderUrl } from '../constants/speech-downloads.constant.js';
import type { SpeechPartInstaller } from '../models/speech-install.model.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechArchiveService } from './speech-archive.service.js';
import { SpeechCatalogService } from './speech-catalog.service.js';
import { SpeechDownloadService } from './speech-download.service.js';
import { SpeechPartsService } from './speech-parts.service.js';


/** The `encoder` part: the Core ML encoder of the model, unpacked beside it on Apple Silicon. */
@Injectable()
export class SpeechEncoderInstallService implements SpeechPartInstaller {
  readonly unpacks = true;

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly catalog: SpeechCatalogService,
    private readonly downloads: SpeechDownloadService,
    private readonly archives: SpeechArchiveService,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
  ) {}

  downloadPath(model: string): string {
    return this.fileSystem.joinPath(this.parts.modelsDirectory(), `${basename(this.parts.encoderDirectory(model))}.zip.part`);
  }

  directory(): string {
    return this.parts.modelsDirectory();
  }

  async install(model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const checksum = this.catalog.offerOf(model)!.encoderSha256;
    const destination = this.parts.encoderDirectory(model);
    const archivePath = this.downloadPath(model);
    await this.files.ensureDirectory(this.parts.modelsDirectory());
    await this.downloads.fetchVerified(encoderUrl(model), checksum, archivePath, signal, onFraction);
    await this.archives.unpackInto(archivePath, this.parts.modelsDirectory(), '.encoder', signal, unpacked =>
      this.archives.replace(this.fileSystem.joinPath(unpacked, basename(destination)), destination));
  }
}
