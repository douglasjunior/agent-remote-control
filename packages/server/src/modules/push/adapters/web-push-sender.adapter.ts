import type { PushSubscriptionJson } from '@agent-remote-control/protocol/push';
import { Injectable } from '@nestjs/common';
import { sendNotification, WebPushError } from 'web-push';

import { VAPID_SUBJECT } from '../constants/push.constant.js';
import type { IPushSenderPort, PushSendOptions, PushSendResult } from '../ports/push-sender.port.js';
import { VapidKeysService } from '../services/vapid-keys.service.js';


/** Sends Web Push straight to the push service named by the subscription, signed with the host's VAPID keys. */
@Injectable()
export class WebPushSenderAdapter implements IPushSenderPort {
  constructor(private readonly vapidKeys: VapidKeysService) {}

  async send(subscription: PushSubscriptionJson, payload: string, options: PushSendOptions): Promise<PushSendResult> {
    try {
      const { publicKey, privateKey } = await this.vapidKeys.keys();
      const { statusCode } = await sendNotification(subscription, payload, {
        vapidDetails: { subject: VAPID_SUBJECT, publicKey, privateKey },
        TTL: options.ttlSeconds,
        urgency: options.urgency,
        topic: options.topic,
      });
      return { status: statusCode };
    } catch (error) {
      return { status: error instanceof WebPushError ? error.statusCode : undefined };
    }
  }
}
