import { Inject, Injectable } from '@nestjs/common';

import { modelUrl } from '../constants/speech-downloads.constant.js';
import type { SpeechPartInstaller } from '../models/speech-install.model.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechCatalogService } from './speech-catalog.service.js';
import { SpeechDownloadService } from './speech-download.service.js';
import { SpeechPartsService } from './speech-parts.service.js';


/** The `model` part: `ggml-<model>.bin`, renamed into place once its checksum matches. */
@Injectable()
export class SpeechModelInstallService implements SpeechPartInstaller {
  readonly unpacks = false;

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly catalog: SpeechCatalogService,
    private readonly downloads: SpeechDownloadService,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
  ) {}

  downloadPath(model: string): string {
    return `${this.parts.downloadedModelFile(model)}.part`;
  }

  directory(): string {
    return this.parts.modelsDirectory();
  }

  async install(model: string, signal: AbortSignal, onFraction: (fraction: number) => void): Promise<void> {
    const checksum = this.catalog.offerOf(model)!.sha256;
    await this.files.ensureDirectory(this.parts.modelsDirectory());
    await this.downloads.fetchVerified(modelUrl(model), checksum, this.downloadPath(model), signal, onFraction);
    await this.files.rename(this.downloadPath(model), this.parts.downloadedModelFile(model));
  }
}
