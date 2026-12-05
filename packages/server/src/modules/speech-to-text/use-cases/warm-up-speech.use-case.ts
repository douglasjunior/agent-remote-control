import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { availableParallelism, tmpdir } from 'node:os';

import { IFileSystemPort } from '../../agent/ports/file-system.port.js';
import { IProcessRunnerPort, type ProcessRunResult } from '../../agent/ports/process-runner.port.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { SpeechWarmUpError } from '../models/speech-warm-up.error.js';
import { ISpeechFilesPort } from '../ports/speech-files.port.js';
import { SpeechDeviceService } from '../services/speech-device.service.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';


/** The first run of a Core ML encoder compiles it for the Neural Engine, which takes from seconds to minutes. */
const WARM_UP_TIMEOUT_MS = 15 * 60 * 1000;

const SAMPLE_RATE = 16_000;
const SAMPLE_SECONDS = 1;

/** A second of silence as 16 kHz mono 16-bit PCM, the format `whisper-cli` reads. */
function silentWav(): Uint8Array {
  const dataBytes = SAMPLE_RATE * SAMPLE_SECONDS * 2;
  const wav = new DataView(new ArrayBuffer(44 + dataBytes));
  const text = (offset: number, value: string) => [...value].forEach((char, index) => wav.setUint8(offset + index, char.charCodeAt(0)));
  text(0, 'RIFF');
  wav.setUint32(4, 36 + dataBytes, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, SAMPLE_RATE, true);
  wav.setUint32(28, SAMPLE_RATE * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  text(36, 'data');
  wav.setUint32(40, dataBytes, true);
  return new Uint8Array(wav.buffer);
}

/**
 * Transcribes a short silent sample, which loads the model on the device whisper.cpp picks and makes it compile what it
 * compiles on first use, and records that device from the output. A run on the GPU that fails is run again on the CPU,
 * and that GPU is recorded as unusable until the driver changes; with `STT_DEVICE` at `gpu` there is no second try and
 * the failure shows.
 */
@Injectable()
export class WarmUpSpeechUseCase {
  private readonly logger = new Logger(WarmUpSpeechUseCase.name);

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly devices: SpeechDeviceService,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    @Inject(ISpeechFilesPort) private readonly files: ISpeechFilesPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
  ) {}

  /** Rejects with a `SpeechWarmUpError` when speech recognition does not run, and with the signal's reason when it aborts. */
  async execute(signal: AbortSignal): Promise<void> {
    await this.devices.prepare(signal);
    const sample = this.fileSystem.joinPath(tmpdir(), `arc-warmup-${randomUUID()}.wav`);
    await this.files.writeFile(sample, silentWav());
    try {
      const first = await this.run(sample, this.devices.cpuOnly(), signal);
      if (first.exitCode === 0) {
        const device = await this.devices.recordRun(first.output);
        if (this.settings.get('STT_DEVICE') === 'gpu' && device.kind === 'cpu') {
          throw new SpeechWarmUpError('No GPU is available to speech recognition, and the speech device is set to use one.');
        }
        return;
      }
      if (this.settings.get('STT_DEVICE') === 'gpu') {
        throw new SpeechWarmUpError('The GPU could not run speech recognition, and the speech device is set to use one.');
      }
      if (this.devices.cpuOnly()) {
        throw this.failed(first);
      }
      const retry = await this.run(sample, true, signal);
      if (retry.exitCode !== 0) {
        throw this.failed(retry);
      }
      await this.devices.markGpuUnusable(first.output);
      await this.devices.recordRun(retry.output);
    } finally {
      await this.files.remove(sample);
    }
  }

  private async run(sample: string, cpuOnly: boolean, signal: AbortSignal): Promise<ProcessRunResult> {
    const result = await this.processRunner.run(
      this.parts.whisperBin() ?? 'whisper-cli',
      [
        '-m', this.parts.modelFile(),
        '-f', sample,
        '-l', 'en',
        '-t', String(this.settings.get('STT_THREADS') || availableParallelism()),
        '-nt',
        ...(cpuOnly ? ['-ng'] : []),
      ],
      { signal: AbortSignal.any([signal, AbortSignal.timeout(WARM_UP_TIMEOUT_MS)]) },
    );
    signal.throwIfAborted();
    return result;
  }

  private failed(result: ProcessRunResult): SpeechWarmUpError {
    this.logger.warn(`speech_warm_up_failed: exit ${result.exitCode}: ${result.output.trim().slice(-500)}`);
    return new SpeechWarmUpError('Speech recognition was installed but did not run on this computer.');
  }
}
