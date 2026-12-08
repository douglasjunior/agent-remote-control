import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { availableParallelism, tmpdir } from 'node:os';

import { IProcessRunnerPort, type ProcessRunResult } from '../../child-processes/ports/process-runner.port.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IFileSystemPort } from '../../storage/ports/file-system.port.js';
import { ISpeechSetupPort } from '../ports/speech-setup.port.js';
import type { ISpeechToTextPort, TranscribeOptions } from '../ports/speech-to-text.port.js';
import { SpeechDeviceService } from '../services/speech-device.service.js';
import { SpeechPartsService } from '../services/speech-parts.service.js';


/** Lines whisper.cpp and ggml print when a GPU backend fails, as opposed to a bad file, a timeout or too little memory for concurrent runs. */
const GPU_FAILURE = /ggml_(?:metal|vulkan|cuda)\w*:.*(?:error|fail)|CUDA error|ggml_backend\w*:.*(?:error|fail)|vk::\w*Error|failed to (?:initialize|create|allocate).*(?:Metal|Vulkan|CUDA)|MTLCommandBuffer.*(?:error|fail)/i;

/** A failure that the CPU run rescues but whose output names no GPU error blames the GPU only when it repeats this many times in a row. */
const GPU_STRIKES = 2;

/**
 * Transcription with the whisper.cpp `whisper-cli` binary; ffmpeg converts any input to 16 kHz mono WAV. The
 * binaries come from `SpeechPartsService`, and the adapter is enabled once the setup is `ready`. With `STT_DEVICE` at
 * `auto`, a failed run is repeated on the CPU, and the GPU is recorded as unusable until the driver changes when the
 * output names a GPU error or the same kind of failure repeats; a timeout never blames it.
 */
@Injectable()
export class WhisperCppAdapter implements ISpeechToTextPort {
  private unexplainedFailures = 0;

  constructor(
    @Inject(IProcessRunnerPort) private readonly processRunner: IProcessRunnerPort,
    @Inject(IFileSystemPort) private readonly fileSystem: IFileSystemPort,
    private readonly parts: SpeechPartsService,
    @Inject(ISpeechSetupPort) private readonly setup: ISpeechSetupPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    private readonly devices: SpeechDeviceService,
  ) {}

  isEnabled(): boolean {
    return this.setup.state().state === 'ready';
  }

  async transcribe(audioPath: string, options?: TranscribeOptions): Promise<string> {
    const workBase = this.fileSystem.joinPath(tmpdir(), `arc-stt-${randomUUID()}`);
    const wavPath = `${workBase}.wav`;
    const textPath = `${workBase}.txt`;
    try {
      await this.run(this.ffmpegBin(), ['-y', '-i', audioPath, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath]);
      const args = [
        '-m', this.parts.modelFile(),
        '-f', wavPath,
        '-l', options?.language ?? this.settings.get('STT_LANGUAGE'),
        '-t', String(this.threads()),
        '-nt', '-np',
        '-otxt', '-of', workBase,
      ];
      await this.transcribeWith(args);
      return ((await this.fileSystem.readText(textPath)) ?? '').trim();
    } finally {
      await this.fileSystem.deleteFile(wavPath);
      await this.fileSystem.deleteFile(textPath);
    }
  }

  private async transcribeWith(args: readonly string[]): Promise<void> {
    const command = this.whisperBin();
    const cpuOnly = this.devices.cpuOnly();
    const first = await this.execute(command, cpuOnly ? [...args, '-ng'] : args);
    if (first.result.exitCode === 0) {
      this.unexplainedFailures = 0;
      return;
    }
    if (first.timedOut || cpuOnly || this.settings.get('STT_DEVICE') !== 'auto' || !this.devices.mayHaveUsedGpu()) {
      throw this.failure(command, first.result);
    }
    const retry = await this.execute(command, [...args, '-ng']);
    if (retry.result.exitCode !== 0) {
      throw this.failure(command, retry.result);
    }
    if (GPU_FAILURE.test(first.result.output) || ++this.unexplainedFailures >= GPU_STRIKES) {
      this.unexplainedFailures = 0;
      await this.devices.markGpuUnusable(first.result.output);
    }
  }

  private async run(command: string, args: readonly string[]): Promise<void> {
    const { result } = await this.execute(command, args);
    if (result.exitCode !== 0) {
      throw this.failure(command, result);
    }
  }

  private async execute(command: string, args: readonly string[]): Promise<{ result: ProcessRunResult; timedOut: boolean }> {
    const signal = AbortSignal.timeout(this.timeoutMs());
    const result = await this.processRunner.run(command, args, { signal });
    return { result, timedOut: signal.aborted };
  }

  private failure(command: string, result: ProcessRunResult): Error {
    return new Error(`${command} failed (exit ${result.exitCode}): ${result.output.trim().slice(-500)}`);
  }

  private ffmpegBin(): string {
    return this.parts.ffmpegBin() ?? 'ffmpeg';
  }

  private whisperBin(): string {
    return this.parts.whisperBin() ?? 'whisper-cli';
  }

  /** `0` uses every CPU. */
  private threads(): number {
    return this.settings.get('STT_THREADS') || availableParallelism();
  }

  private timeoutMs(): number {
    return this.settings.get('STT_TIMEOUT_MS');
  }
}
