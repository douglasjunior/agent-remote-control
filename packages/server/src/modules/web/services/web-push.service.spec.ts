import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { createWebPush } from '../testing/web-push.fixture.js';


const phone = { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'p', auth: 'a' } };

describe('WebPushService', () => {
  it('should answer the key with the public key of the host', async () => {
    const { service } = createWebPush();

    await expect(service.key()).resolves.toEqual({ type: 'push.key', enabled: true, publicKey: expect.any(String) });
  });

  it('should keep a subscription and report it to the requester', async () => {
    const { service, store } = createWebPush();

    await expect(service.subscribe('r1', phone)).resolves.toEqual({ type: 'push.result', requestId: 'r1', ok: true });

    expect(await store.list()).toEqual([phone]);
  });

  it('should refuse a subscription while push is off', async () => {
    const { service } = createWebPush(new StubRuntimeSettings({ PUSH_ENABLED: false }));

    await expect(service.subscribe('r1', phone)).resolves.toMatchObject({
      type: 'push.result',
      requestId: 'r1',
      ok: false,
      error: 'Push notifications are turned off on this host',
    });
  });

  it('should forget a subscription', async () => {
    const { service, store } = createWebPush();
    await store.save(phone);

    await expect(service.unsubscribe('r2', phone.endpoint)).resolves.toEqual({ type: 'push.result', requestId: 'r2', ok: true });

    expect(await store.list()).toEqual([]);
  });
});
