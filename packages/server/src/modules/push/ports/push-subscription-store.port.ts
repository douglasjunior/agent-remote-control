import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';


export type PushFailure = {
  readonly count: number;
  readonly since: Date;
};

export interface IPushSubscriptionStorePort {
  /** Keeps one subscription per endpoint: a known endpoint takes the new keys and starts with no failure. */
  save(subscription: PushSubscriptionJson): Promise<void>;
  remove(endpoint: string): Promise<void>;
  list(): Promise<readonly PushSubscriptionJson[]>;
  /** Counts one more answer that said the subscription is gone; `undefined` when the subscription is not stored. */
  recordFailure(endpoint: string, at: Date): Promise<PushFailure | undefined>;
  clearFailures(endpoint: string): Promise<void>;
}

export const IPushSubscriptionStorePort = Symbol('IPushSubscriptionStorePort');
