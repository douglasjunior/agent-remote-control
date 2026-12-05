import { Inject, Injectable } from '@nestjs/common';

import { IProcessRunnerPort } from '../../agent/ports/process-runner.port.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';

import { SpeechCatalogService } from './speech-catalog.service.js';


const IMAGE = 'whisper-cli.exe';

/** Windows will not replace or delete an executable that runs; the setup checks first and says so, instead of failing midway. */
@Injectable()
export class SpeechToolsLockService {
  constructor(
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    private readonly catalog: SpeechCatalogService,
  ) {}

  /** Rejects with a `SpeechSetupError` while a `whisper-cli.exe` runs. Elsewhere files can be replaced under a running program. */
  async assertUnlocked(signal?: AbortSignal): Promise<void> {
    if (this.catalog.platform() !== 'win32') {
      return;
    }
    const { output } = await this.processRunner.run('tasklist', ['/FI', `IMAGENAME eq ${IMAGE}`, '/NH'], { signal });
    if (output.toLowerCase().includes(IMAGE)) {
      throw new SpeechSetupError('Speech recognition is transcribing right now. Try again in a moment.');
    }
  }
}
