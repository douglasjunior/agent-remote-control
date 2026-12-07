import type { SpeechMissingPart } from '@agent-remote-control/protocol/speech';
import { Inject, Injectable } from '@nestjs/common';

import { DataDirectoryService } from '../../paths/services/data-directory.service.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';

import { SpeechCatalogService } from './speech-catalog.service.js';


export type SpeechExecutable = 'whisper-cli' | 'ffmpeg';

/** Where the parts of speech recognition live and which of them are missing. */
@Injectable()
export class SpeechPartsService {
  constructor(
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    private readonly dataDirectory: DataDirectoryService,
    private readonly catalog: SpeechCatalogService,
  ) {}

  /** `DATA_DIR/speech`, which holds everything the tools part installs. */
  speechDirectory(): string {
    return this.fileSystem.joinPath(this.dataDirectory.resolve(), 'speech');
  }

  /** The folder the tools archive is unpacked into. */
  binDirectory(): string {
    return this.fileSystem.joinPath(this.speechDirectory(), 'bin');
  }

  /** The folder of the model files, the one the Docker image has always used. */
  modelsDirectory(): string {
    return this.fileSystem.joinPath(this.dataDirectory.resolve(), 'models');
  }

  modelName(): string {
    return this.settings.get('STT_MODEL');
  }

  /** `STT_MODEL_PATH`, or the file of the model `STT_MODEL` names. */
  modelFile(): string {
    return this.settings.get('STT_MODEL_PATH') || this.downloadedModelFile();
  }

  downloadedModelFile(model = this.modelName()): string {
    return this.fileSystem.joinPath(this.modelsDirectory(), `ggml-${model}.bin`);
  }

  encoderDirectory(model = this.modelName()): string {
    return this.fileSystem.joinPath(this.modelsDirectory(), `ggml-${model}-encoder.mlmodelc`);
  }

  /** The executable the setup unpacks into the bin folder. */
  installedExecutable(name: SpeechExecutable): string {
    return this.fileSystem.joinPath(this.binDirectory(), this.catalog.platform() === 'win32' ? `${name}.exe` : name);
  }

  /** The `whisper-cli` to run: `STT_WHISPER_BIN`, else the one in the bin folder, else the one on the `PATH`; `null` when there is none. */
  whisperBin(): string | null {
    return this.resolve('STT_WHISPER_BIN', 'whisper-cli');
  }

  ffmpegBin(): string | null {
    return this.resolve('STT_FFMPEG_BIN', 'ffmpeg');
  }

  /**
   * The parts speech recognition lacks for `model`, with the download size of each; a part this system has nothing to
   * download for is `available: false`. While the tools are missing and not offered, the model and encoder are not
   * offered either: they would download and still not run.
   */
  missing(model = this.modelName()): SpeechMissingPart[] {
    const missing: SpeechMissingPart[] = [];
    if (this.whisperBin() === null || this.ffmpegBin() === null) {
      const archive = this.catalog.toolsArchive();
      missing.push({ part: 'tools', bytes: archive?.size ?? 0, available: archive !== undefined });
    }
    const own = this.settings.get('STT_MODEL_PATH') !== '';
    const offer = own ? undefined : this.catalog.models().find(candidate => candidate.name === model);
    if (!this.files.exists(own ? this.modelFile() : this.downloadedModelFile(model))) {
      missing.push({ part: 'model', bytes: offer?.bytes ?? 0, available: offer !== undefined });
    }
    if (offer && this.catalog.encoderOffered() && !this.files.exists(this.encoderDirectory(model))) {
      missing.push({ part: 'encoder', bytes: offer.encoderBytes, available: true });
    }
    const toolsNotOffered = missing.some(item => item.part === 'tools' && !item.available);
    return toolsNotOffered ? missing.map(item => ({ ...item, bytes: 0, available: false })) : missing;
  }

  private resolve(setting: 'STT_WHISPER_BIN' | 'STT_FFMPEG_BIN', name: SpeechExecutable): string | null {
    const configured = this.settings.get(setting);
    if (configured) {
      return configured;
    }
    const installed = this.installedExecutable(name);
    return this.files.exists(installed) ? installed : this.fileSystem.resolveInPath(name);
  }
}
