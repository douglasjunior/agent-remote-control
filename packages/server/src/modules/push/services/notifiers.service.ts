import type { PushPayload } from '@agent-remote-control/protocol/push';
import { Inject, Injectable } from '@nestjs/common';

import { ISupervisorPort } from '../../host-supervisor/ports/supervisor.port.js';
import { IRuntimeSettingsPort } from '../../settings/ports/runtime-settings.port.js';
import { NOTIFICATION_TEXTS } from '../constants/notification-texts.constant.js';
import type { IPushNotifierPort } from '../ports/push-notifier.port.js';

import { PushNotifierService } from './push-notifier.service.js';


/**
 * Sends each notification as Web Push to the subscribed devices and, under the desktop app, as a `notify` message the
 * app shows as a native notification, whatever the push subscriptions. `PUSH_ENABLED` off sends neither.
 */
@Injectable()
export class NotifiersService implements IPushNotifierPort {
  constructor(
    private readonly push: PushNotifierService,
    @Inject(ISupervisorPort) private readonly supervisor: ISupervisorPort,
    @Inject(IRuntimeSettingsPort) private readonly settings: IRuntimeSettingsPort,
  ) {}

  notify(notification: PushPayload): void {
    if (!this.settings.get('PUSH_ENABLED')) {
      return;
    }
    this.push.notify(notification);
    if (this.supervisor.attached) {
      this.supervisor.send({ type: 'notify', kind: notification.type, ...NOTIFICATION_TEXTS[notification.type], conversationId: notification.conversationId });
    }
  }
}
