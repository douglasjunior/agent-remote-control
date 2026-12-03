import { Inject, Injectable } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { VapidKeysService } from '../services/vapid-keys.service.js';


export type PushConfig = {
  readonly enabled: boolean;
  /** The key a device subscribes with; empty while push is off, so no key pair is created for a host that never sends. */
  readonly publicKey: string;
};

@Injectable()
export class GetPushConfigUseCase {
  constructor(
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
    private readonly vapidKeys: VapidKeysService,
  ) {}

  async execute(): Promise<PushConfig> {
    if (!this.settings.get('PUSH_ENABLED')) {
      return { enabled: false, publicKey: '' };
    }
    return { enabled: true, publicKey: (await this.vapidKeys.keys()).publicKey };
  }
}
