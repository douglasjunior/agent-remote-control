import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';
import { failureOf, type Refused } from '@agent-remote-control/protocol/server-message';
import { Inject, Injectable } from '@nestjs/common';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { IPushSubscriptionStorePort } from '../ports/push-subscription-store.port.js';


export type PushOutcome = { readonly ok: true } | Refused;

@Injectable()
export class RegisterPushSubscriptionUseCase {
  constructor(
    @Inject(IPushSubscriptionStorePort) private readonly store: IPushSubscriptionStorePort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  async execute(subscription: PushSubscriptionJson): Promise<PushOutcome> {
    if (!this.settings.get('PUSH_ENABLED')) {
      return { ok: false, ...failureOf('push.disabled') };
    }
    await this.store.save(subscription);
    return { ok: true };
  }
}
