import type { CodedFields } from '@agent-remote-control/protocol/message-text';
import { codedFieldsOf, type MessageCode } from '@agent-remote-control/protocol/server-message';
import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { ISettingsChangeNotifierPort } from '../../settings/ports/settings-change-notifier.port.js';
import { SpeechSetupError } from '../models/speech-setup.error.js';
import type { ISpeechSetupPort } from '../ports/speech-setup.port.js';
import { InstallSpeechToolsUseCase } from '../use-cases/install-speech-tools.use-case.js';
import { RemoveSpeechToolsUseCase } from '../use-cases/remove-speech-tools.use-case.js';
import { WarmUpSpeechUseCase } from '../use-cases/warm-up-speech.use-case.js';

import { SpeechDeviceService } from './speech-device.service.js';
import { SpeechInstallRunService } from './speech-install-run.service.js';
import { SpeechPartsService } from './speech-parts.service.js';


/** The settings that decide which parts are missing or how they run, which clears an earlier failure and re-reads the state. */
const SPEECH_SETTINGS: ReadonlySet<string> = new Set(['STT_MODEL', 'STT_MODEL_PATH', 'STT_WHISPER_BIN', 'STT_FFMPEG_BIN', 'STT_DEVICE']);

/** What went wrong and whether it came from the warm-up, which stays true while no part is missing. */
type Failure = { readonly reason: string; readonly fromWarmUp: boolean } & CodedFields<MessageCode>;

@Injectable()
export class SpeechSetupService implements ISpeechSetupPort, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SpeechSetupService.name);
  private failure?: Failure;
  private refreshing = false;
  private readonly listeners = new Set<() => void>();
  private readonly stops: (() => void)[] = [];

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly installation: InstallSpeechToolsUseCase,
    private readonly runs: SpeechInstallRunService,
    private readonly removal: RemoveSpeechToolsUseCase,
    private readonly warmUp: WarmUpSpeechUseCase,
    private readonly devices: SpeechDeviceService,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    @Inject(ISettingsChangeNotifierPort) private readonly notifier: ISettingsChangeNotifierPort,
  ) {}

  /** Reads the device records and then looks for the device when the driver changed or none was found yet, in the background. */
  onModuleInit(): void {
    this.stops.push(
      this.runs.onChange(() => this.notify()),
      this.devices.onChange(() => this.notify()),
      this.notifier.onChange((keys) => {
        if (keys.some(key => SPEECH_SETTINGS.has(key))) {
          this.failure = undefined;
          this.notify();
        }
        if (keys.includes('STT_DEVICE')) {
          void this.refreshDevice(true);
        }
      }),
    );
    void this.loadDevices();
  }

  private async loadDevices(): Promise<void> {
    try {
      await this.devices.load();
    } catch (error) {
      this.logger.warn(`speech_devices_unreadable: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    this.notify();
    await this.refreshDevice(false);
  }

  onModuleDestroy(): void {
    this.stops.forEach(stop => stop());
  }

  state(): SpeechSetupState {
    if (this.settings.get('STT_PROVIDER') === 'none') {
      return { state: 'disabled' };
    }
    const running = this.runs.progress();
    if (running) {
      return { state: 'installing', ...running };
    }
    const missing = this.parts.missing();
    if (this.failure !== undefined && (this.failure.fromWarmUp || missing.length > 0)) {
      const { reason, code, params } = this.failure;
      return { state: 'failed', reason, ...(code && { code }), ...(params && { params }) };
    }
    return missing.length === 0
      ? { state: 'ready' }
      : { state: 'missing', parts: missing, bytes: missing.reduce((sum, item) => sum + item.bytes, 0) };
  }

  async install(options?: { readonly cuda?: boolean }): Promise<void> {
    if (this.settings.get('STT_PROVIDER') === 'none') {
      return;
    }
    this.failure = undefined;
    const outcome = await this.installation.execute(options);
    if (!outcome.ok && !outcome.cancelled) {
      this.failure = { reason: outcome.reason, ...(outcome.code && { code: outcome.code }), ...(outcome.params && { params: outcome.params }), fromWarmUp: outcome.stage === 'warmup' };
    }
    this.notify();
  }

  cancel(): void {
    this.runs.cancel();
  }

  async remove(): Promise<void> {
    const outcome = await this.removal.execute();
    this.failure = outcome.ok ? undefined : { reason: outcome.reason, ...(outcome.code && { code: outcome.code }), ...(outcome.params && { params: outcome.params }), fromWarmUp: false };
    this.notify();
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Finds the device when everything is installed and no setup runs, without a progress step: voice messages are
   * transcribed meanwhile. A change of `STT_DEVICE` (`force`) looks again even when a device is known.
   */
  private async refreshDevice(force: boolean): Promise<void> {
    if (this.refreshing || this.runs.progress() !== undefined || this.settings.get('STT_PROVIDER') === 'none' || this.parts.missing().length > 0) {
      return;
    }
    this.refreshing = true;
    try {
      if (force || await this.devices.needsWarmUp()) {
        await this.warmUp.execute(new AbortController().signal);
      }
    } catch (error) {
      if (error instanceof SpeechSetupError) {
        this.failure = { reason: error.message, ...codedFieldsOf(error), fromWarmUp: true };
      } else {
        this.logger.warn(`speech_device_refresh_failed: ${error instanceof Error ? error.message : String(error)}`);
      }
    } finally {
      this.refreshing = false;
      this.notify();
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
