import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';
import { Inject, Injectable } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IPushSubscriptionStorePort } from '../ports/push-subscription-store.port.js';


export type PushOutcome = { readonly ok: true } | { readonly ok: false; readonly error: string };

@Injectable()
export class RegisterPushSubscriptionUseCase {
  constructor(
    @Inject(IPushSubscriptionStorePort) private readonly store: IPushSubscriptionStorePort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  async execute(subscription: PushSubscriptionJson): Promise<PushOutcome> {
    if (!this.settings.get('PUSH_ENABLED')) {
      return { ok: false, error: 'Push notifications are turned off on this host' };
    }
    await this.store.save(subscription);
    return { ok: true };
  }
}
