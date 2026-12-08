import { Logger } from '@nestjs/common';

import { FakeSupervisor } from '../../host-supervisor/testing/fake-supervisor.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { FakePushSender } from '../testing/fake-push-sender.js';
import { FakePushSubscriptionStore } from '../testing/fake-push-subscription-store.js';

import { NotifiersService } from './notifiers.service.js';
import { PushNotifierService } from './push-notifier.service.js';


describe('NotifiersService', () => {
  let store: FakePushSubscriptionStore;
  let sender: FakePushSender;
  let settings: StubRuntimeSettings;

  const create = (supervisor: FakeSupervisor) => new NotifiersService(new PushNotifierService(store, sender), supervisor, settings);

  beforeEach(async () => {
    rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    store = new FakePushSubscriptionStore();
    sender = new FakePushSender();
    settings = new StubRuntimeSettings();
    await store.save({ endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'p', auth: 'a' } });
  });

  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should push to the subscribed devices and ask the desktop app for a native notification', async () => {
    const supervisor = new FakeSupervisor();

    create(supervisor).notify({ type: 'question', conversationId: 'web-1' });

    expect(supervisor.sent).toEqual([{ type: 'notify', kind: 'question', title: 'An agent has a question', body: 'Open the conversation to answer it.', conversationId: 'web-1' }]);
    await rs.waitFor(() => expect(sender.sent).toHaveLength(1));
  });

  it('should only push when no app supervises the server', async () => {
    const supervisor = new FakeSupervisor(false);

    create(supervisor).notify({ type: 'turn', conversationId: 'web-1' });

    expect(supervisor.sent).toEqual([]);
    await rs.waitFor(() => expect(sender.sent).toHaveLength(1));
  });

  it('should send neither a push nor a native notification while notifications are turned off', async () => {
    rs.useFakeTimers({ toFake: ['setTimeout'] });
    const supervisor = new FakeSupervisor();
    settings.set('PUSH_ENABLED', false);

    create(supervisor).notify({ type: 'question', conversationId: 'web-1' });
    await rs.advanceTimersByTimeAsync(0);

    expect(supervisor.sent).toEqual([]);
    expect(sender.sent).toEqual([]);
    rs.useRealTimers();
  });
});
