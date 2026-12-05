import { dataDirectoryAt } from '../../paths/testing/fixed-directories.js';
import { VapidKeysService } from '../../push/services/vapid-keys.service.js';
import { FakePushSubscriptionStore } from '../../push/testing/fake-push-subscription-store.js';
import { GetPushConfigUseCase } from '../../push/use-cases/get-push-config.use-case.js';
import { RegisterPushSubscriptionUseCase } from '../../push/use-cases/register-push-subscription.use-case.js';
import { RemovePushSubscriptionUseCase } from '../../push/use-cases/remove-push-subscription.use-case.js';
import { StubRuntimeSettings } from '../../settings/testing/stub-runtime-settings.js';
import { InMemoryLockedFilesFake } from '../../storage/testing/in-memory-locked-files.fake.js';
import { WebPushService } from '../services/web-push.service.js';


/** The real push use cases over a fake subscription store and in-memory key files. */
export function createWebPush(settings = new StubRuntimeSettings()) {
  const store = new FakePushSubscriptionStore();
  const keys = new VapidKeysService(dataDirectoryAt('/data'), new InMemoryLockedFilesFake());
  const service = new WebPushService(
    new GetPushConfigUseCase(settings, keys),
    new RegisterPushSubscriptionUseCase(store, settings),
    new RemovePushSubscriptionUseCase(store),
  );
  return { service, store, settings };
}
