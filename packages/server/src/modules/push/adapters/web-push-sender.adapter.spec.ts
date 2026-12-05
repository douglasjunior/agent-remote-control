import { sendNotification, WebPushError } from 'web-push';
import * as actualWebPush from 'web-push' with { rstest: 'importActual' };

import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { VAPID_SUBJECT } from '../constants/push.constant.js';
import { VapidKeysService } from '../services/vapid-keys.service.js';

import { WebPushSenderAdapter } from './web-push-sender.adapter.js';


rs.mock('web-push', () => ({ ...actualWebPush, sendNotification: rs.fn() }));

const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'p', auth: 'a' } };
const options = { ttlSeconds: 600, urgency: 'high', topic: 'topic' } as const;

describe('WebPushSenderAdapter', () => {
  const send = rs.mocked(sendNotification);
  let keys: VapidKeysService;
  let sender: WebPushSenderAdapter;

  beforeEach(() => {
    send.mockReset();
    keys = new VapidKeysService(dataDirectoryAt('/data'), new InMemoryLockedFilesFake());
    sender = new WebPushSenderAdapter(keys);
  });

  it('should send the payload signed with the host keys, a neutral subject and the options', async () => {
    send.mockResolvedValue({ statusCode: 201, body: '', headers: {} });

    await expect(sender.send(subscription, '{"type":"turn"}', options)).resolves.toEqual({ status: 201 });

    const { publicKey, privateKey } = await keys.keys();
    expect(send).toHaveBeenCalledWith(subscription, '{"type":"turn"}', {
      vapidDetails: { subject: VAPID_SUBJECT, publicKey, privateKey },
      TTL: 600,
      urgency: 'high',
      topic: 'topic',
    });
    expect(VAPID_SUBJECT).not.toContain('@');
  });

  it('should answer with the status of a refusal', async () => {
    send.mockRejectedValue(new WebPushError('Received unexpected response code', 410, {}, '', subscription.endpoint));

    await expect(sender.send(subscription, '{}', options)).resolves.toEqual({ status: 410 });
  });

  it('should answer without a status when the push service was not reached', async () => {
    send.mockRejectedValue(new Error('getaddrinfo ENOTFOUND'));

    await expect(sender.send(subscription, '{}', options)).resolves.toEqual({ status: undefined });
  });
});
