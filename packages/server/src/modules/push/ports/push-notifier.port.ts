import type { PushPayload } from '@agent-remote-control/protocol/push';


export interface IPushNotifierPort {
  /** Sends the push to every subscribed device without waiting, and never throws. */
  notify(notification: PushPayload): void;
}

export const IPushNotifierPort = Symbol('IPushNotifierPort');
