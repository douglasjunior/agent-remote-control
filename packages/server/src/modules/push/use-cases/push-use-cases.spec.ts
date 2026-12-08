import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { VapidKeysService } from '../services/vapid-keys.service.js';
import { FakePushSubscriptionStore } from '../testing/fake-push-subscription-store.js';

import { GetPushConfigUseCase } from './get-push-config.use-case.js';
import { RegisterPushSubscriptionUseCase } from './register-push-subscription.use-case.js';
import { RemovePushSubscriptionUseCase } from './remove-push-subscription.use-case.js';


const phone = { endpoint: 'https://fcm.googleapis.com/fcm/send/phone', keys: { p256dh: 'p', auth: 'a' } };

describe('push use cases', () => {
  let files: InMemoryLockedFilesFake;
  let store: FakePushSubscriptionStore;
  let settings: StubRuntimeSettings;

  beforeEach(() => {
    files = new InMemoryLockedFilesFake();
    store = new FakePushSubscriptionStore();
    settings = new StubRuntimeSettings();
  });

  describe('GetPushConfigUseCase', () => {
    const useCase = () => new GetPushConfigUseCase(settings, new VapidKeysService(dataDirectoryAt('/data'), files));

    it('should give the public key while push is on', async () => {
      const config = await useCase().execute();

      expect(config).toEqual({ enabled: true, publicKey: expect.stringMatching(/^[\w-]{87}$/) });
    });

    it('should give no key, and create none, while push is off', async () => {
      settings.set('PUSH_ENABLED', false);

      await expect(useCase().execute()).resolves.toEqual({ enabled: false, publicKey: '' });
      expect(files.contents.size).toBe(0);
    });
  });

  describe('RegisterPushSubscriptionUseCase', () => {
    it('should keep the subscription while push is on', async () => {
      await expect(new RegisterPushSubscriptionUseCase(store, settings).execute(phone)).resolves.toEqual({ ok: true });

      expect(await store.list()).toEqual([phone]);
    });

    it('should refuse the subscription while push is off', async () => {
      settings.set('PUSH_ENABLED', false);

      await expect(new RegisterPushSubscriptionUseCase(store, settings).execute(phone)).resolves.toMatchObject({
        ok: false,
        error: 'Push notifications are turned off on this host',
      });
      expect(await store.list()).toEqual([]);
    });
  });

  describe('RemovePushSubscriptionUseCase', () => {
    it('should forget the subscription', async () => {
      await store.save(phone);

      await new RemovePushSubscriptionUseCase(store).execute(phone.endpoint);

      expect(await store.list()).toEqual([]);
    });
  });
});
