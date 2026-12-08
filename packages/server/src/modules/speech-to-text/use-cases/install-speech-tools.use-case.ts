import { codedFieldsOf, reasonOf } from '@agent-remote-control/protocol/server-message';
import type { SpeechPart } from '@agent-remote-control/protocol/speech';
import { Injectable, Logger } from '@nestjs/common';

import type { SpeechDownload, SpeechInstallOutcome, SpeechInstallReport, SpeechPartInstaller } from '../models/speech-install.model.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import { SpeechWarmUpError } from '../models/speech-warm-up.error.js';
import { SpeechCatalogService } from '../services/speech-catalog.service.js';
import { SpeechCudaInstallService } from '../services/speech-cuda-install.service.js';
import { SpeechDeviceService } from '../services/speech-device.service.js';
import { SpeechDiskSpaceService } from '../services/speech-disk-space.service.js';
import { SpeechEncoderInstallService } from '../services/speech-encoder-install.service.js';
import { SpeechInstallRunService } from '../services/speech-install-run.service.js';
import { SpeechModelInstallService } from '../services/speech-model-install.service.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';
import { SpeechToolsInstallService } from '../services/speech-tools-install.service.js';

import { WarmUpSpeechUseCase } from './warm-up-speech.use-case.js';


export type SpeechInstallOptions = {
  /** Also installs the NVIDIA GPU backend, when it is offered. */
  readonly cuda?: boolean;
};

/**
 * Downloads what speech recognition lacks, part by part, and ends with a warm-up transcription. Every file goes to a
 * `.part` file that a later attempt resumes, and it is used only after its checksum matches.
 */
@Injectable()
export class InstallSpeechToolsUseCase {
  private readonly logger = new Logger(InstallSpeechToolsUseCase.name);
  private readonly installers: Readonly<Record<SpeechPart, SpeechPartInstaller>>;

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly catalog: SpeechCatalogService,
    private readonly devices: SpeechDeviceService,
    private readonly runs: SpeechInstallRunService,
    private readonly diskSpace: SpeechDiskSpaceService,
    private readonly warmUp: WarmUpSpeechUseCase,
    tools: SpeechToolsInstallService,
    model: SpeechModelInstallService,
    encoder: SpeechEncoderInstallService,
    cuda: SpeechCudaInstallService,
  ) {
    this.installers = { tools, model, encoder, cuda };
  }

  /** Never rejects; a call while a run is going gets that run's outcome, whatever options it brings. */
  execute(options: SpeechInstallOptions = {}): Promise<SpeechInstallOutcome> {
    return this.runs.start((signal, report) => this.attempt(signal, options.cuda === true, report));
  }

  /** Runs again when `STT_MODEL` changed meanwhile, so the run ends with the model the settings name now. */
  private async attempt(signal: AbortSignal, cuda: boolean, report: SpeechInstallReport): Promise<SpeechInstallOutcome> {
    try {
      let model: string;
      let withCuda = cuda;
      do {
        model = this.parts.modelName();
        const outcome = await this.pass(model, withCuda, signal, report);
        if (!outcome.ok) {
          return outcome;
        }
        withCuda = false;
      } while (this.parts.modelName() !== model);
      return { ok: true };
    } catch (error) {
      if (signal.aborted) {
        return { ok: false, cancelled: true, ...reasonOf('speech.cancelled') };
      }
      if (error instanceof SpeechWarmUpError) {
        return { ok: false, cancelled: false, reason: error.message, ...codedFieldsOf(error), stage: 'warmup' };
      }
      if (error instanceof SpeechSetupError) {
        return { ok: false, cancelled: false, reason: error.message, ...codedFieldsOf(error) };
      }
      this.logger.error(`speech_install_failed: ${error instanceof Error ? error.message : String(error)}`);
      return { ok: false, cancelled: false, ...reasonOf('speech.installFailed') };
    }
  }

  private async pass(model: string, cuda: boolean, signal: AbortSignal, report: SpeechInstallReport): Promise<SpeechInstallOutcome> {
    const missing = this.parts.missing(model);
    const downloads = missing.filter(item => item.available).map(item => this.downloadOf(item.part, item.bytes, model));
    const cudaArchive = this.catalog.cudaArchive();
    if (cuda && cudaArchive !== undefined && this.devices.cuda().state === 'offered') {
      downloads.push(this.downloadOf('cuda', cudaArchive.size, model));
    }
    if (downloads.length === 0 && missing.length > 0) {
      return { ok: false, cancelled: false, ...reasonOf('speech.notOffered') };
    }
    await this.diskSpace.ensureRoom(downloads);
    const total = downloads.reduce((sum, item) => sum + item.bytes, 0);
    let done = 0;
    for (const item of downloads) {
      const base = done;
      report(item.part, base / total);
      await this.installers[item.part].install(model, signal, fraction => report(item.part, (base + item.bytes * fraction) / total));
      done += item.bytes;
    }
    if (downloads.length > 0 || (await this.devices.needsWarmUp(signal))) {
      report('warmup', 1);
      await this.warmUp.execute(signal);
    }
    return { ok: true };
  }

  private downloadOf(part: SpeechPart, bytes: number, model: string): SpeechDownload {
    const installer = this.installers[part];
    return { part, bytes, downloadPath: installer.downloadPath(model), directory: installer.directory(), unpacked: installer.unpacks };
  }
}
