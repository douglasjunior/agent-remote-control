import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';

import type { IPushSubscriptionStorePort, PushFailure } from '../ports/push-subscription-store.port.js';


export class FakePushSubscriptionStore implements IPushSubscriptionStorePort {
  readonly subscriptions = new Map<string, PushSubscriptionJson>();
  readonly failures = new Map<string, PushFailure>();

  async save(subscription: PushSubscriptionJson): Promise<void> {
    this.subscriptions.set(subscription.endpoint, subscription);
    this.failures.delete(subscription.endpoint);
  }

  async remove(endpoint: string): Promise<void> {
    this.subscriptions.delete(endpoint);
    this.failures.delete(endpoint);
  }

  async list(): Promise<readonly PushSubscriptionJson[]> {
    return [...this.subscriptions.values()];
  }

  async recordFailure(endpoint: string, at: Date): Promise<PushFailure | undefined> {
    const previous = this.failures.get(endpoint);
    const failure = { count: (previous?.count ?? 0) + 1, since: previous?.since ?? at };
    this.failures.set(endpoint, failure);
    return failure;
  }

  async clearFailures(endpoint: string): Promise<void> {
    this.failures.delete(endpoint);
  }
}
