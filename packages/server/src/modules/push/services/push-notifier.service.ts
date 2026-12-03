import type { PushPayload, PushSubscriptionJson } from '@agent-remote-control/protocol/push';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';

import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { PRUNE_AFTER_FAILURES, PRUNE_GRACE_MS, QUESTION_PUSH_TTL_SECONDS, TURN_PUSH_TTL_SECONDS } from '../constants/push.constant.js';
import type { IPushNotifierPort } from '../ports/push-notifier.port.js';
import { IPushSenderPort, type PushSendOptions } from '../ports/push-sender.port.js';
import { IPushSubscriptionStorePort } from '../ports/push-subscription-store.port.js';


/** The longest topic the Web Push protocol allows. */
const TOPIC_LENGTH = 32;

/**
 * Sends a push to every subscribed device. A question waiting for the user, and an agent that waits for its CLI, a
 * login or its usage limit, are `high` urgency, so the device wakes for them; a finished or failed turn is `normal`. Repeats for one conversation share a topic and collapse at the push service.
 */
@Injectable()
export class PushNotifierService implements IPushNotifierPort {
  private readonly logger = new Logger(PushNotifierService.name);

  constructor(
    @Inject(IPushSubscriptionStorePort) private readonly store: IPushSubscriptionStorePort,
    @Inject(IPushSenderPort) private readonly sender: IPushSenderPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  notify(notification: PushPayload): void {
    this.deliver(notification).catch((error: unknown) => {
      this.logger.warn(`push_failed: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  private async deliver(notification: PushPayload): Promise<void> {
    if (!this.settings.get('PUSH_ENABLED')) {
      return;
    }
    const payload = JSON.stringify(notification);
    const options = this.optionsFor(notification);
    await Promise.all((await this.store.list()).map(subscription => this.sendTo(subscription, payload, options)));
  }

  private optionsFor({ type, conversationId }: PushPayload): PushSendOptions {
    const topic = createHash('sha256').update(`${type}:${conversationId}`).digest('base64url').slice(0, TOPIC_LENGTH);
    return type === 'question' || type === 'setup' || type === 'login' || type === 'quota'
      ? { ttlSeconds: QUESTION_PUSH_TTL_SECONDS, urgency: 'high', topic }
      : { ttlSeconds: TURN_PUSH_TTL_SECONDS, urgency: 'normal', topic };
  }

  private async sendTo(subscription: PushSubscriptionJson, payload: string, options: PushSendOptions): Promise<void> {
    const { status } = await this.sender.send(subscription, payload, options);
    if (status !== undefined && status >= 200 && status < 300) {
      await this.store.clearFailures(subscription.endpoint);
    } else if (status === 404 || status === 410) {
      await this.countGone(subscription.endpoint);
    } else if (status === 401 || status === 403) {
      this.logger.error(`push_keys_rejected: ${this.hostOf(subscription.endpoint)} answered ${status}; the VAPID keys of this host are not the ones the device subscribed with`);
    } else {
      this.logger.warn(`push_not_sent: ${this.hostOf(subscription.endpoint)} answered ${status ?? 'nothing'}`);
    }
  }

  private async countGone(endpoint: string): Promise<void> {
    const failure = await this.store.recordFailure(endpoint, new Date());
    if (failure && failure.count >= PRUNE_AFTER_FAILURES && Date.now() - failure.since.getTime() >= PRUNE_GRACE_MS) {
      await this.store.remove(endpoint);
      this.logger.log(`push_subscription_pruned: ${this.hostOf(endpoint)}`);
    }
  }

  /** The endpoint is a capability to push to the device, so only its host is logged. */
  private hostOf(endpoint: string): string {
    return new URL(endpoint).hostname;
  }
}
