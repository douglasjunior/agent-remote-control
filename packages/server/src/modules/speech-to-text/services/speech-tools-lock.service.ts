import { messageOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';

import { SpeechCatalogService } from './speech-catalog.service.js';


/** The programs of the tools archive that a transcription runs. */
const IMAGES = ['whisper-cli.exe', 'ffmpeg.exe'];

/** Windows will not replace or delete an executable that runs; the setup checks first and says so, instead of failing midway. */
@Injectable()
export class SpeechToolsLockService {
  constructor(
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    private readonly catalog: SpeechCatalogService,
  ) {}

  /** Rejects with a `SpeechSetupError` while a `whisper-cli.exe` or `ffmpeg.exe` runs. Elsewhere files can be replaced under a running program. */
  async assertUnlocked(signal?: AbortSignal): Promise<void> {
    if (this.catalog.platform() !== 'win32') {
      return;
    }
    for (const image of IMAGES) {
      const { output } = await this.processRunner.run('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/NH'], { signal });
      if (output.toLowerCase().includes(image)) {
        throw new SpeechSetupError(messageOf('speech.transcribing'));
      }
    }
  }
}
