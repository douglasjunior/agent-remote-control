import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ConnectionProvider } from '../../connection/connection-context.js';
import { FakePushRegistration } from '../../push/testing/fake-push-browser.js';
import { FakeServerConnection } from '../../test/fake-server-connection.js';

import { PushNotificationsControl } from './push-notifications-control.js';


const KEY = 'BAECAw';
const ENABLE = { name: 'Notify me on this device' };
const DISABLE = { name: 'Stop notifying this device' };

type Answers = { enabled: boolean; subscribe: { ok: true } | { ok: false; error: string } | 'silent' };

describe('PushNotificationsControl', () => {
  let connection: FakeServerConnection;
  let registration: FakePushRegistration;
  let worker: { register: ReturnType<typeof rs.fn>; getRegistration: ReturnType<typeof rs.fn>; addEventListener: ReturnType<typeof rs.fn>; removeEventListener: ReturnType<typeof rs.fn> };
  let notification: { permission: NotificationPermission; requestPermission: ReturnType<typeof rs.fn> };
  let answers: Answers;

  const sent = (type: ClientCommand['type']) => connection.sent.filter(command => command.type === type);

  /** The host: answers the key, and a subscription or its removal with the next result. */
  const hostAnswers = () => {
    const original = connection.send.bind(connection);
    connection.send = (command) => {
      original(command);
      if (command.type === 'push.key') {
        connection.emitEvent({ type: 'push.key', enabled: answers.enabled, publicKey: answers.enabled ? KEY : '' });
      } else if (command.type === 'push.subscribe' && answers.subscribe !== 'silent') {
        connection.emitEvent({ type: 'push.result', requestId: command.requestId, ...answers.subscribe });
      } else if (command.type === 'push.unsubscribe') {
        connection.emitEvent({ type: 'push.result', requestId: command.requestId, ok: true });
      }
    };
  };

  const mount = async () => {
    const view = render(
      <ConnectionProvider connection={connection}>
        <PushNotificationsControl />
      </ConnectionProvider>,
    );
    act(() => connection.emitStatus('open'));
    return view;
  };

  beforeEach(() => {
    connection = new FakeServerConnection();
    registration = new FakePushRegistration();
    registration.active = {};
    worker = {
      register: rs.fn(async () => registration),
      getRegistration: rs.fn(async () => undefined),
      addEventListener: rs.fn(),
      removeEventListener: rs.fn(),
    };
    notification = { permission: 'default', requestPermission: rs.fn(async () => 'granted') };
    answers = { enabled: true, subscribe: { ok: true } };
    Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true });
    rs.stubGlobal('PushManager', class {});
    rs.stubGlobal('Notification', notification);
    hostAnswers();
  });

  afterEach(() => {
    cleanup();
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    rs.unstubAllGlobals();
  });

  it('should explain a browser that cannot push, and leave the button off', async () => {
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;

    await mount();

    expect(screen.getByRole('button', ENABLE)).toBeDisabled();
    expect(screen.getByText(/add the app to the Home Screen/)).toBeInTheDocument();
    expect(connection.sent).toEqual([]);
  });

  it('should offer to subscribe once the host answers that push is on', async () => {
    await mount();

    expect(await screen.findByRole('button', ENABLE)).toBeEnabled();
    expect(sent('push.key')).toHaveLength(1);
    expect(sent('push.subscribe')).toEqual([]);
  });

  it('should say the host sends no push while PUSH_ENABLED is off', async () => {
    answers.enabled = false;

    await mount();

    expect(await screen.findByText(/This host does not send push notifications/)).toBeInTheDocument();
    expect(screen.getByRole('button', ENABLE)).toBeDisabled();
  });

  it('should ask for the permission from the click, then subscribe with the key of the host and send the subscription', async () => {
    const user = userEvent.setup();
    await mount();

    await user.click(await screen.findByRole('button', ENABLE));

    expect(await screen.findByRole('button', DISABLE)).toBeEnabled();
    expect(notification.requestPermission).toHaveBeenCalledTimes(1);
    expect(worker.register).toHaveBeenCalledWith('/push-sw.js', { scope: '/push/local/' });
    expect(registration.pushManager.subscribed).toEqual([{ userVisibleOnly: true, applicationServerKey: new Uint8Array([4, 1, 2, 3]) }]);
    expect(sent('push.subscribe')).toEqual([
      {
        type: 'push.subscribe',
        requestId: expect.any(String),
        subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/device-1', keys: { p256dh: 'p256dh-key', auth: 'auth-secret' } },
      },
    ]);
  });

  it.each([
    ['denied', 'The browser blocks notifications for this site'],
    ['default', undefined],
  ] as const)('should stay off when the permission prompt answers %s', async (permission, note) => {
    notification.requestPermission.mockResolvedValue(permission);
    const user = userEvent.setup();
    await mount();

    await user.click(await screen.findByRole('button', ENABLE));

    await waitFor(() => expect(screen.getByRole('button', ENABLE)).toBeEnabled());
    if (note) {
      expect(screen.getByText(new RegExp(note))).toBeInTheDocument();
    }
    expect(sent('push.subscribe')).toEqual([]);
  });

  it('should show the reason when the host refuses the subscription', async () => {
    answers.subscribe = { ok: false, error: 'Push notifications are turned off on this host' };
    const user = userEvent.setup();
    await mount();

    await user.click(await screen.findByRole('button', ENABLE));

    expect(await screen.findByRole('alert')).toHaveTextContent('Push notifications are turned off on this host');
    expect(screen.getByRole('button', ENABLE)).toBeEnabled();
  });

  it('should show a browser that gave an incomplete subscription as an error', async () => {
    const user = userEvent.setup();
    await mount();
    await screen.findByRole('button', ENABLE);
    rs.spyOn(registration.pushManager, 'subscribe').mockImplementation(async () => {
      const subscription = registration.pushManager.makeSubscription(null);
      subscription.toJSON = () => ({ endpoint: subscription.endpoint, keys: { p256dh: 'only-one' } }) as ReturnType<typeof subscription.toJSON>;
      return subscription;
    });

    await user.click(screen.getByRole('button', ENABLE));

    expect(await screen.findByRole('alert')).toHaveTextContent('The browser gave an incomplete subscription');
  });

  it('should say the host is off when it turns push off between the check and the click', async () => {
    const user = userEvent.setup();
    await mount();
    await screen.findByRole('button', ENABLE);
    answers.enabled = false;

    await user.click(screen.getByRole('button', ENABLE));

    expect(await screen.findByText(/This host does not send push notifications/)).toBeInTheDocument();
  });

  it('should send the subscription again every time the connection opens', async () => {
    registration.pushManager.current = registration.pushManager.makeSubscription(new Uint8Array([4, 1, 2, 3]));
    notification.permission = 'granted';
    worker.getRegistration.mockResolvedValue(registration);

    await mount();

    expect(await screen.findByRole('button', DISABLE)).toBeEnabled();
    expect(worker.getRegistration).toHaveBeenCalledWith('/push/local/');
    expect(sent('push.subscribe')).toHaveLength(1);

    act(() => connection.emitStatus('closed'));
    act(() => connection.emitStatus('open'));

    await waitFor(() => expect(sent('push.subscribe')).toHaveLength(2));
    expect(registration.pushManager.subscribed).toEqual([]);
  });

  it('should subscribe again with the new key when the host created a new pair', async () => {
    registration.pushManager.current = registration.pushManager.makeSubscription(new Uint8Array([4, 9, 9, 9]));
    notification.permission = 'granted';
    worker.getRegistration.mockResolvedValue(registration);

    await mount();

    expect(await screen.findByRole('button', DISABLE)).toBeEnabled();
    expect(registration.pushManager.subscribed).toEqual([{ userVisibleOnly: true, applicationServerKey: new Uint8Array([4, 1, 2, 3]) }]);
  });

  it('should send the subscription again when the worker says the browser replaced it', async () => {
    registration.pushManager.current = registration.pushManager.makeSubscription(new Uint8Array([4, 1, 2, 3]));
    notification.permission = 'granted';
    worker.getRegistration.mockResolvedValue(registration);
    await mount();
    await screen.findByRole('button', DISABLE);
    const [type, listener] = worker.addEventListener.mock.calls[0];

    act(() => listener({ data: { type: 'other' } }));
    act(() => listener({ data: { type: 'arc.push.subscription-changed' } }));

    expect(type).toBe('message');
    await waitFor(() => expect(sent('push.subscribe')).toHaveLength(2));
  });

  it('should stop listening to the worker when it unmounts', async () => {
    const { unmount } = await mount();
    await screen.findByRole('button', ENABLE);

    unmount();

    expect(worker.removeEventListener).toHaveBeenCalledWith('message', worker.addEventListener.mock.calls[0][1]);
  });

  it('should tell the user the notifications are blocked when the permission was denied earlier', async () => {
    notification.permission = 'denied';

    await mount();

    expect(await screen.findByText(/The browser blocks notifications for this site/)).toBeInTheDocument();
  });

  it('should remove the subscription from the host and from the browser when the user stops the notifications', async () => {
    registration.pushManager.current = registration.pushManager.makeSubscription(new Uint8Array([4, 1, 2, 3]));
    const subscription = registration.pushManager.current;
    notification.permission = 'granted';
    worker.getRegistration.mockResolvedValue(registration);
    const user = userEvent.setup();
    await mount();

    await user.click(await screen.findByRole('button', DISABLE));

    expect(await screen.findByRole('button', ENABLE)).toBeEnabled();
    expect(sent('push.unsubscribe')).toEqual([{ type: 'push.unsubscribe', requestId: expect.any(String), endpoint: subscription.endpoint }]);
    expect(subscription.unsubscribe).toHaveBeenCalled();
  });

  it('should drop the subscription of the browser even when the host cannot be reached', async () => {
    registration.pushManager.current = registration.pushManager.makeSubscription(new Uint8Array([4, 1, 2, 3]));
    const subscription = registration.pushManager.current;
    notification.permission = 'granted';
    worker.getRegistration.mockResolvedValue(registration);
    const user = userEvent.setup();
    await mount();
    await screen.findByRole('button', DISABLE);
    const answer = connection.send;
    connection.send = (command) => {
      if (command.type === 'push.unsubscribe') {
        connection.emitEvent({ type: 'push.result', requestId: command.requestId, ok: false, error: 'Database is locked' });
        return;
      }
      answer(command);
    };

    await user.click(screen.getByRole('button', DISABLE));

    expect(await screen.findByRole('alert')).toHaveTextContent('Database is locked');
    expect(subscription.unsubscribe).toHaveBeenCalled();
    expect(screen.getByRole('button', ENABLE)).toBeEnabled();
  });

  it('should only turn off when there is no subscription to remove', async () => {
    registration.pushManager.current = registration.pushManager.makeSubscription(new Uint8Array([4, 1, 2, 3]));
    notification.permission = 'granted';
    worker.getRegistration.mockResolvedValue(registration);
    const user = userEvent.setup();
    await mount();
    await screen.findByRole('button', DISABLE);
    registration.pushManager.current = null;

    await user.click(screen.getByRole('button', DISABLE));

    expect(await screen.findByRole('button', ENABLE)).toBeEnabled();
    expect(sent('push.unsubscribe')).toEqual([]);
  });
});

describe('PushNotificationsControl without an answer from the host', () => {
  afterEach(() => {
    cleanup();
    delete (navigator as { serviceWorker?: unknown }).serviceWorker;
    rs.unstubAllGlobals();
    rs.useRealTimers();
  });

  it('should give up after a while and show the error', async () => {
    rs.useFakeTimers();
    Object.defineProperty(navigator, 'serviceWorker', { value: { addEventListener: rs.fn(), removeEventListener: rs.fn(), getRegistration: rs.fn() }, configurable: true });
    rs.stubGlobal('PushManager', class {});
    rs.stubGlobal('Notification', { permission: 'default', requestPermission: rs.fn() });
    const connection = new FakeServerConnection();
    render(
      <ConnectionProvider connection={connection}>
        <PushNotificationsControl />
      </ConnectionProvider>,
    );
    act(() => connection.emitStatus('open'));

    await act(async () => {
      await rs.advanceTimersByTimeAsync(10_000);
    });

    expect(screen.getByRole('alert')).toHaveTextContent('The host did not answer');
  });
});
