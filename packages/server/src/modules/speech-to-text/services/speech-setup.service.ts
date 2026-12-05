import type { SpeechSetupState } from '@agent-remote-control/protocol/speech';
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { ISettingsChangeNotifierPort } from '../../settings/ports/settings-change-notifier.port.js';
import type { ISpeechSetupPort } from '../ports/speech-setup.port.js';
import { InstallSpeechToolsUseCase } from '../use-cases/install-speech-tools.use-case.js';
import { RemoveSpeechToolsUseCase } from '../use-cases/remove-speech-tools.use-case.js';

import { SpeechPartsService } from './speech-parts.service.js';


/** The settings that decide which parts are missing, which clears an earlier failure and re-reads the state. */
const SPEECH_SETTINGS: ReadonlySet<string> = new Set(['STT_MODEL', 'STT_MODEL_PATH', 'STT_WHISPER_BIN', 'STT_FFMPEG_BIN']);

@Injectable()
export class SpeechSetupService implements ISpeechSetupPort, OnModuleInit, OnModuleDestroy {
  private failure?: string;
  private readonly listeners = new Set<() => void>();
  private readonly stops: (() => void)[] = [];

  constructor(
    private readonly parts: SpeechPartsService,
    private readonly installation: InstallSpeechToolsUseCase,
    private readonly removal: RemoveSpeechToolsUseCase,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    @Inject(ISettingsChangeNotifierPort) private readonly notifier: ISettingsChangeNotifierPort,
  ) {}

  onModuleInit(): void {
    this.stops.push(
      this.installation.onChange(() => this.notify()),
      this.notifier.onChange((keys) => {
        if (keys.some(key => SPEECH_SETTINGS.has(key))) {
          this.failure = undefined;
          this.notify();
        }
      }),
    );
  }

  onModuleDestroy(): void {
    this.stops.forEach(stop => stop());
  }

  state(): SpeechSetupState {
    if (this.settings.get('STT_PROVIDER') === 'none') {
      return { state: 'disabled' };
    }
    const running = this.installation.progress();
    if (running) {
      return { state: 'installing', ...running };
    }
    if (this.failure !== undefined) {
      return { state: 'failed', reason: this.failure };
    }
    const missing = this.parts.missing();
    return missing.length === 0
      ? { state: 'ready' }
      : { state: 'missing', parts: missing, bytes: missing.reduce((sum, item) => sum + item.bytes, 0) };
  }

  async install(): Promise<void> {
    if (this.settings.get('STT_PROVIDER') === 'none') {
      return;
    }
    this.failure = undefined;
    const outcome = await this.installation.execute();
    if (!outcome.ok && !outcome.cancelled) {
      this.failure = outcome.reason;
    }
    this.notify();
  }

  cancel(): void {
    this.installation.cancel();
  }

  async remove(): Promise<void> {
    const outcome = await this.removal.execute();
    this.failure = outcome.ok ? undefined : outcome.reason;
    this.notify();
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
