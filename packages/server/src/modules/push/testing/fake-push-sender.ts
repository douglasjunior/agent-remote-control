import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';

import type { IPushSenderPort, PushSendOptions, PushSendResult } from '../ports/push-sender.port.js';


/** Answers with the status given for the endpoint, `201` for the others, and records what it was asked to send. */
export class FakePushSender implements IPushSenderPort {
  readonly sent: { subscription: PushSubscriptionJson; payload: string; options: PushSendOptions }[] = [];
  readonly statuses = new Map<string, number | undefined>();

  async send(subscription: PushSubscriptionJson, payload: string, options: PushSendOptions): Promise<PushSendResult> {
    this.sent.push({ subscription, payload, options });
    return { status: this.statuses.has(subscription.endpoint) ? this.statuses.get(subscription.endpoint) : 201 };
  }
}
