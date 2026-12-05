import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';


export type PushSendOptions = {
  readonly ttlSeconds: number;
  readonly urgency: 'high' | 'normal' | 'low';
  /** Collapses a push still waiting at the push service with a later one that has the same topic. */
  readonly topic: string;
};

/** The HTTP status of the push service's answer; `undefined` when it could not be reached. */
export type PushSendResult = {
  readonly status: number | undefined;
};

export interface IPushSenderPort {
  /** Never rejects: a failure is a result. */
  send(subscription: PushSubscriptionJson, payload: string, options: PushSendOptions): Promise<PushSendResult>;
}

export const IPushSenderPort = Symbol('IPushSenderPort');
