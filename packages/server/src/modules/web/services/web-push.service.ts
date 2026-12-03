import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { Injectable } from '@nestjs/common';

import { GetPushConfigUseCase } from '../../push/use-cases/get-push-config.use-case.js';
import { RegisterPushSubscriptionUseCase } from '../../push/use-cases/register-push-subscription.use-case.js';
import { RemovePushSubscriptionUseCase } from '../../push/use-cases/remove-push-subscription.use-case.js';


type PushKeyEvent = Extract<ServerEvent, { type: 'push.key' }>;
type PushResultEvent = Extract<ServerEvent, { type: 'push.result' }>;

/** The push commands of the web channel: the key a device subscribes with, and the device's subscription. */
@Injectable()
export class WebPushService {
  constructor(
    private readonly getConfig: GetPushConfigUseCase,
    private readonly register: RegisterPushSubscriptionUseCase,
    private readonly remove: RemovePushSubscriptionUseCase,
  ) {}

  async key(): Promise<PushKeyEvent> {
    return { type: 'push.key', ...await this.getConfig.execute() };
  }

  async subscribe(requestId: string, subscription: PushSubscriptionJson): Promise<PushResultEvent> {
    return { type: 'push.result', requestId, ...await this.register.execute(subscription) };
  }

  async unsubscribe(requestId: string, endpoint: string): Promise<PushResultEvent> {
    await this.remove.execute(endpoint);
    return { type: 'push.result', requestId, ok: true };
  }
}
