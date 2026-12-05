import { Logger } from '@nestjs/common';

import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { PRUNE_GRACE_MS, QUESTION_PUSH_TTL_SECONDS, TURN_PUSH_TTL_SECONDS } from '../constants/push.constant.js';
import { FakePushSender } from '../testing/fake-push-sender.js';
import { FakePushSubscriptionStore } from '../testing/fake-push-subscription-store.js';

import { PushNotifierService } from './push-notifier.service.js';


const phone = { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'p', auth: 'a' } };
const laptop = { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/laptop', keys: { p256dh: 'p2', auth: 'a2' } };

describe('PushNotifierService', () => {
  let store: FakePushSubscriptionStore;
  let sender: FakePushSender;
  let settings: StubRuntimeSettings;
  let notifier: PushNotifierService;
  let warn: ReturnType<typeof rs.spyOn>;
  let error: ReturnType<typeof rs.spyOn>;

  beforeEach(async () => {
    store = new FakePushSubscriptionStore();
    sender = new FakePushSender();
    settings = new StubRuntimeSettings();
    notifier = new PushNotifierService(store, sender, settings);
    warn = rs.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    error = rs.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    rs.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await store.save(phone);
    await store.save(laptop);
  });

  afterEach(() => {
    rs.restoreAllMocks();
    rs.useRealTimers();
  });

  it('should send a question as a high urgency push of ids only to every device', async () => {
    notifier.notify({ type: 'question', conversationId: 'web-1' });
    await rs.waitFor(() => expect(sender.sent).toHaveLength(2));

    expect(sender.sent.map(({ subscription }) => subscription.endpoint)).toEqual([phone.endpoint, laptop.endpoint]);
    expect(JSON.parse(sender.sent[0].payload)).toEqual({ type: 'question', conversationId: 'web-1' });
    expect(sender.sent[0].options).toMatchObject({ urgency: 'high', ttlSeconds: QUESTION_PUSH_TTL_SECONDS });
    expect(sender.sent[0].options.topic).toMatch(/^[\w-]{1,32}$/);
  });

  it('should send a finished turn as a normal urgency push with its own topic', async () => {
    notifier.notify({ type: 'question', conversationId: 'web-1' });
    notifier.notify({ type: 'turn', conversationId: 'web-1' });
    await rs.waitFor(() => expect(sender.sent).toHaveLength(4));

    const [question, turn] = [sender.sent[0].options, sender.sent[2].options];
    expect(turn).toMatchObject({ urgency: 'normal', ttlSeconds: TURN_PUSH_TTL_SECONDS });
    expect(turn.topic).not.toBe(question.topic);
  });

  it.each([
    ['setup', 'high', QUESTION_PUSH_TTL_SECONDS],
    ['login', 'high', QUESTION_PUSH_TTL_SECONDS],
    ['quota', 'high', QUESTION_PUSH_TTL_SECONDS],
    ['failed', 'normal', TURN_PUSH_TTL_SECONDS],
  ] as const)('should send an agent stopped for %s with %s urgency', async (type, urgency, ttlSeconds) => {
    notifier.notify({ type, conversationId: 'web-1' });
    await rs.waitFor(() => expect(sender.sent).toHaveLength(2));

    expect(sender.sent[0].options).toMatchObject({ urgency, ttlSeconds });
  });

  it('should give repeats for one conversation and type the same topic', async () => {
    notifier.notify({ type: 'question', conversationId: 'web-1' });
    notifier.notify({ type: 'question', conversationId: 'web-1' });
    await rs.waitFor(() => expect(sender.sent).toHaveLength(4));

    expect(sender.sent[0].options.topic).toBe(sender.sent[2].options.topic);
  });

  it('should send nothing while push is turned off', async () => {
    settings.set('PUSH_ENABLED', false);
    notifier.notify({ type: 'question', conversationId: 'while-off' });
    settings.set('PUSH_ENABLED', true);
    notifier.notify({ type: 'question', conversationId: 'while-on' });
    await rs.waitFor(() => expect(sender.sent).toHaveLength(2));

    expect(sender.sent.map(({ payload }) => JSON.parse(payload).conversationId)).toEqual(['while-on', 'while-on']);
  });

  it('should clear the failures of a device the push service accepts', async () => {
    await store.recordFailure(phone.endpoint, new Date());

    notifier.notify({ type: 'turn', conversationId: 'web-1' });
    await rs.waitFor(() => expect(store.failures.has(phone.endpoint)).toBe(false));
  });

  it('should keep a device that answers 410 until it failed repeatedly over the grace period', async () => {
    rs.useFakeTimers({ toFake: ['Date'] });
    sender.statuses.set(phone.endpoint, 410);
    const failTimes = async (count: number) => {
      notifier.notify({ type: 'turn', conversationId: 'web-1' });
      await rs.waitFor(() => expect(store.failures.get(phone.endpoint)?.count).toBe(count));
    };

    await failTimes(1);
    await failTimes(2);
    await failTimes(3);
    expect(store.subscriptions.has(phone.endpoint)).toBe(true);

    rs.setSystemTime(Date.now() + PRUNE_GRACE_MS);
    notifier.notify({ type: 'turn', conversationId: 'web-1' });
    await rs.waitFor(() => expect(store.subscriptions.has(phone.endpoint)).toBe(false));
    expect(store.subscriptions.has(laptop.endpoint)).toBe(true);
  });

  it('should count a 404 like a 410 and tolerate a device removed meanwhile', async () => {
    sender.statuses.set(phone.endpoint, 404);
    rs.spyOn(store, 'recordFailure').mockResolvedValueOnce(undefined);

    notifier.notify({ type: 'turn', conversationId: 'web-1' });
    await rs.waitFor(() => expect(sender.sent).toHaveLength(2));

    expect(store.subscriptions.has(phone.endpoint)).toBe(true);
  });

  it('should log rejected keys as an error that names the host and not the endpoint', async () => {
    sender.statuses.set(phone.endpoint, 401);

    notifier.notify({ type: 'turn', conversationId: 'web-1' });
    await rs.waitFor(() => expect(error).toHaveBeenCalledTimes(1));

    expect(error.mock.calls[0][0]).toContain('push_keys_rejected: fcm.googleapis.com answered 401');
    expect(error.mock.calls[0][0]).not.toContain('/send/phone');
  });

  it('should warn about any other answer, and about a push service that was not reached', async () => {
    sender.statuses.set(phone.endpoint, 429);
    sender.statuses.set(laptop.endpoint, undefined);

    notifier.notify({ type: 'turn', conversationId: 'web-1' });
    await rs.waitFor(() => expect(warn).toHaveBeenCalledTimes(2));

    expect(warn.mock.calls.map(([message]) => message)).toEqual([
      'push_not_sent: fcm.googleapis.com answered 429',
      'push_not_sent: updates.push.services.mozilla.com answered nothing',
    ]);
  });

  it('should log a store failure instead of throwing', async () => {
    rs.spyOn(store, 'list').mockRejectedValueOnce(new Error('database is locked'));

    notifier.notify({ type: 'turn', conversationId: 'web-1' });
    await rs.waitFor(() => expect(warn).toHaveBeenCalledWith('push_failed: database is locked'));
  });

  it('should log a failure that is not an Error', async () => {
    rs.spyOn(store, 'list').mockRejectedValueOnce('boom');

    notifier.notify({ type: 'turn', conversationId: 'web-1' });
    await rs.waitFor(() => expect(warn).toHaveBeenCalledWith('push_failed: boom'));
  });
});
