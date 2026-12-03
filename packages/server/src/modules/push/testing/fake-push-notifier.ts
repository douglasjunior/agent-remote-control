import type { PushPayload } from '@agent-remote-control/protocol/push';

import type { IPushNotifierPort } from '../ports/push-notifier.port.js';


export class FakePushNotifier implements IPushNotifierPort {
  readonly notifications: PushPayload[] = [];

  notify(notification: PushPayload): void {
    this.notifications.push(notification);
  }
}
