import type { CodedFields } from '@agent-remote-control/protocol/message-text';
import { codedFieldsOf, type MessageCode, reasonOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { SpeechSetupError } from '../models/speech-setup.error.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';
import { SpeechDeviceService } from '../services/speech-device.service.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsLockService } from '../services/speech-tools-lock.service.js';

import { InstallSpeechToolsUseCase } from './install-speech-tools.use-case.js';


export type SpeechRemoveOutcome = { readonly ok: true } | ({ readonly ok: false; readonly reason: string } & CodedFields<MessageCode>);

/**
 * Deletes what the setup downloaded: the `DATA_DIR/speech` folder, and the model and the encoder `STT_MODEL` names.
 * A model file given by `STT_MODEL_PATH` is the person's own and stays. A setup requested while it deletes starts when
 * it is done.
 */
@Injectable()
export class RemoveSpeechToolsUseCase {
  private readonly logger = new Logger(RemoveSpeechToolsUseCase.name);

  constructor(
    private readonly installation: InstallSpeechToolsUseCase,
    private readonly parts: SpeechPartsService,
    private readonly lock: SpeechToolsLockService,
    private readonly devices: SpeechDeviceService,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
  ) {}

  async execute(): Promise<SpeechRemoveOutcome> {
    try {
      await this.installation.exclusively(async () => {
        await this.lock.assertUnlocked();
        const model = this.parts.downloadedModelFile();
        const encoder = this.parts.encoderDirectory();
        const partials = [model, `${encoder}.zip`].flatMap(file => [`${file}.part`, `${file}.part.etag`]);
        for (const path of [this.parts.speechDirectory(), model, encoder, ...partials]) {
          await this.files.remove(path);
        }
        this.devices.forget();
      });
      return { ok: true };
    } catch (error) {
      if (error instanceof SpeechSetupError) {
        return { ok: false, reason: error.message, ...codedFieldsOf(error) };
      }
      this.logger.error(`speech_remove_failed: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false, ...reasonOf('speech.removeFailed') };
    }
  }
}
