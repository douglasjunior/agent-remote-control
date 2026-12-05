import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { noteFrom, noteOf } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { ISpeechSetupPort } from '../../speech-to-text/ports/speech-setup.port.js';
import { SpeechCatalogService } from '../../speech-to-text/services/speech-catalog.service.js';
import { SpeechDeviceService } from '../../speech-to-text/services/speech-device.service.js';
import type { IClientConnection } from '../ports/client-transport.port.js';

import { WebConnectionRegistryService } from './web-connection-registry.service.js';
import { WebSettingsService } from './web-settings.service.js';


type SpeechStatusEvent = Extract<ServerEvent, { type: 'speech.status' }>;

/**
 * Speech recognition for the web channel: the `speech.status` event every connection gets after `auth.ok` and on each
 * change of the setup, and the commands that install, cancel and remove it. The model is one of the offered ones, and
 * choosing it saves `STT_MODEL`.
 */
@Injectable()
export class WebSpeechService implements OnModuleInit, OnModuleDestroy {
  private stop?: () => void;

  constructor(
    @Inject(ISpeechSetupPort) private readonly setup: ISpeechSetupPort,
    private readonly catalog: SpeechCatalogService,
    private readonly devices: SpeechDeviceService,
    @Inject(IRuntimeSettingsPort) private readonly runtime: IRuntimeSettingsPort,
    private readonly settings: WebSettingsService,
    private readonly registry: WebConnectionRegistryService,
  ) {}

  onModuleInit(): void {
    this.stop = this.setup.onChange(() => this.registry.broadcast(this.status()));
  }

  onModuleDestroy(): void {
    this.stop?.();
  }

  status(): SpeechStatusEvent {
    const device = this.devices.current();
    const recommended = this.catalog.recommendedModel(device);
    return {
      type: 'speech.status',
      setup: this.setup.state(),
      model: this.runtime.get('STT_MODEL'),
      models: this.catalog.models().map(({ name, bytes }) => ({ name, bytes, recommended: name === recommended })),
      device,
      unusableGpu: this.devices.unusableGpu(),
      cuda: this.devices.cuda(),
      platform: this.catalog.platform(),
    };
  }

  /** Resolves when the setup ends. */
  async install(connection: IClientConnection, model?: string, cuda?: boolean): Promise<void> {
    if (model !== undefined && model !== this.runtime.get('STT_MODEL')) {
      if (!this.catalog.models().some(offer => offer.name === model)) {
        connection.send({ type: 'error', ...noteOf('speech.modelNotOffered', { model }) });
        return;
      }
      const saved = await this.settings.set({ STT_MODEL: model }, connection);
      if (!saved.ok) {
        connection.send({ type: 'error', ...noteFrom(saved) });
        return;
      }
    }
    await this.setup.install({ cuda });
  }

  cancel(): void {
    this.setup.cancel();
  }

  remove(): Promise<void> {
    return this.setup.remove();
  }
}
