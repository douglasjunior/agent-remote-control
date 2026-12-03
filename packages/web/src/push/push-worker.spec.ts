import { findPushRegistration, isPushSupported, PUSH_WORKER_URL, pushHostId, pushScope, registerPushWorker, subscribeToHost } from './push-worker.js';
import { FakePushRegistration } from './testing/fake-push-browser.js';


const HOST = '0123456789abcdef0123';

describe('push scope', () => {
  it('should name the host by its instance id, or local when the page serves itself', () => {
    expect(pushHostId(`/i/${HOST}/c/web-1`)).toBe(HOST);
    expect(pushHostId('/c/web-1')).toBe('local');
    expect(pushScope(HOST)).toBe(`/push/${HOST}/`);
  });
});

describe('isPushSupported', () => {
  afterEach(() => {
    rs.unstubAllGlobals();
  });

  it('should need the service worker, the Push API and notifications', () => {
    expect(isPushSupported()).toBe(false);

    rs.stubGlobal('navigator', { serviceWorker: {} });
    rs.stubGlobal('PushManager', class {});
    expect(isPushSupported()).toBe(false);

    rs.stubGlobal('Notification', class {});
    expect(isPushSupported()).toBe(true);
  });
});

describe('push registrations', () => {
  let registration: FakePushRegistration;
  const register = rs.fn();
  const getRegistration = rs.fn();

  beforeEach(() => {
    registration = new FakePushRegistration();
    register.mockReset().mockResolvedValue(registration);
    getRegistration.mockReset().mockResolvedValue(registration);
    rs.stubGlobal('navigator', { serviceWorker: { register, getRegistration } });
  });

  afterEach(() => {
    rs.unstubAllGlobals();
  });

  it('should register one worker for the scope of the host', async () => {
    registration.active = {};

    await expect(registerPushWorker(HOST)).resolves.toBe(registration);

    expect(register).toHaveBeenCalledWith(PUSH_WORKER_URL, { scope: `/push/${HOST}/` });
  });

  it('should wait for the registration to be active instead of the ready promise', async () => {
    const worker = registration.install();
    let done = false;

    const registered = registerPushWorker(HOST).then(() => {
      done = true;
    });
    worker.change('installed');
    await Promise.resolve();
    expect(done).toBe(false);
    worker.change('activating');
    registration.active = {};
    worker.change('activated');
    await registered;

    expect(done).toBe(true);
  });

  it('should find the registration of a host', async () => {
    await expect(findPushRegistration(HOST)).resolves.toBe(registration);

    expect(getRegistration).toHaveBeenCalledWith(`/push/${HOST}/`);
  });
});

describe('subscribeToHost', () => {
  const KEY = 'BAECAw';

  it('should subscribe with the key of the host, visible to the user', async () => {
    const registration = new FakePushRegistration();

    const subscription = await subscribeToHost(registration as unknown as ServiceWorkerRegistration, KEY);

    expect(registration.pushManager.subscribed).toEqual([{ userVisibleOnly: true, applicationServerKey: new Uint8Array([4, 1, 2, 3]) }]);
    expect(subscription).toBe(registration.pushManager.current);
  });

  it('should keep the subscription bound to the same key', async () => {
    const registration = new FakePushRegistration();
    const first = await subscribeToHost(registration as unknown as ServiceWorkerRegistration, KEY);

    await expect(subscribeToHost(registration as unknown as ServiceWorkerRegistration, KEY)).resolves.toBe(first);

    expect(registration.pushManager.subscribed).toHaveLength(1);
  });

  it('should replace a subscription bound to another key, since a registration holds one', async () => {
    const registration = new FakePushRegistration();
    const old = await subscribeToHost(registration as unknown as ServiceWorkerRegistration, 'BAAAAA');

    const replaced = await subscribeToHost(registration as unknown as ServiceWorkerRegistration, KEY);

    expect(old.unsubscribe).toHaveBeenCalled();
    expect(replaced).not.toBe(old);
    expect(registration.pushManager.subscribed).toHaveLength(2);
  });

  it('should replace a subscription that holds no key', async () => {
    const registration = new FakePushRegistration();
    registration.pushManager.current = registration.pushManager.makeSubscription(null);

    await subscribeToHost(registration as unknown as ServiceWorkerRegistration, KEY);

    expect(registration.pushManager.subscribed).toHaveLength(1);
  });
});
