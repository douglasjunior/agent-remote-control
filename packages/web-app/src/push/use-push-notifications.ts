import type { ClientCommand } from '@agent-remote-control/protocol/client-command';
import type { ServerEvent } from '@agent-remote-control/protocol/server-event';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useConnection } from '../connection/connection-context.js';
import type { IServerConnection } from '../connection/server-connection.js';
import { i18n } from '../i18n/i18n.js';
import { serverText } from '../i18n/server-message.js';
import { randomId } from '../lib/random-id.js';

import { findPushRegistration, isPushSupported, pushHostId, registerPushWorker, SUBSCRIPTION_CHANGED, subscribeToHost } from './push-worker.js';


/**
 * `unsupported`: the browser has no Push API (on iOS, only a web app added to the Home Screen has it). `blocked`: the
 * user denied the permission. `host-off`: the host does not send push (`PUSH_ENABLED`).
 */
export type PushStatus = 'checking' | 'unsupported' | 'off' | 'on' | 'busy' | 'blocked' | 'host-off';

const ANSWER_TIMEOUT_MS = 10_000;

function ask<Answer extends ServerEvent>(
  connection: IServerConnection,
  command: ClientCommand,
  answerTo: (event: ServerEvent) => Answer | undefined,
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new Error(i18n.t('push.hostDidNotAnswer', { ns: 'preview' })));
    }, ANSWER_TIMEOUT_MS);
    const stop = connection.onEvent((event) => {
      const answer = answerTo(event);
      if (answer) {
        clearTimeout(timer);
        stop();
        resolve(answer);
      }
    });
    connection.send(command);
  });
}

function askKey(connection: IServerConnection) {
  return ask(connection, { type: 'push.key' }, event => (event.type === 'push.key' ? event : undefined));
}

async function askResult(connection: IServerConnection, command: Extract<ClientCommand, { requestId: string }>): Promise<void> {
  const result = await ask(connection, command, event => (event.type === 'push.result' && event.requestId === command.requestId ? event : undefined));
  if (!result.ok) {
    throw new Error(serverText(result.error, result));
  }
}

function sendSubscription(connection: IServerConnection, subscription: PushSubscription): Promise<void> {
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) {
    return Promise.reject(new Error(i18n.t('push.incompleteSubscription', { ns: 'preview' })));
  }
  return askResult(connection, {
    type: 'push.subscribe',
    requestId: randomId(),
    subscription: { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
  });
}

/**
 * Push notifications of this device for the host of the page: the user turns them on from a click, the subscription
 * goes to the host every time the connection opens (and when the browser replaces it), and turning them off removes it.
 */
export function usePushNotifications() {
  const { connection, status: connectionStatus } = useConnection();
  const hostId = useMemo(() => pushHostId(location.pathname), []);
  const supported = isPushSupported();
  const [status, setStatus] = useState<PushStatus>(supported ? 'checking' : 'unsupported');
  const [error, setError] = useState<string | null>(null);
  const [resync, setResync] = useState(0);

  useEffect(() => {
    if (!supported) {
      return undefined;
    }
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === SUBSCRIPTION_CHANGED) {
        setResync(count => count + 1);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [supported]);

  useEffect(() => {
    if (!supported || connectionStatus !== 'open') {
      return undefined;
    }
    let current = true;
    const check = async () => {
      const { enabled, publicKey } = await askKey(connection);
      if (!enabled) {
        return 'host-off';
      }
      const registration = await findPushRegistration(hostId);
      if (Notification.permission === 'granted' && registration && await registration.pushManager.getSubscription()) {
        await sendSubscription(connection, await subscribeToHost(registration, publicKey));
        return 'on';
      }
      return Notification.permission === 'denied' ? 'blocked' : 'off';
    };
    check().then(
      (next) => {
        if (current) {
          setStatus(next);
        }
      },
      (failure: unknown) => {
        if (current) {
          setStatus('off');
          setError(failure instanceof Error ? failure.message : String(failure));
        }
      },
    );
    return () => {
      current = false;
    };
  }, [supported, connection, connectionStatus, hostId, resync]);

  /** Runs from the click: the permission prompt needs the user gesture, so it comes before anything is awaited. */
  const enable = useCallback(async () => {
    setError(null);
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setStatus(permission === 'denied' ? 'blocked' : 'off');
      return;
    }
    setStatus('busy');
    try {
      const { enabled, publicKey } = await askKey(connection);
      if (!enabled) {
        setStatus('host-off');
        return;
      }
      const registration = await registerPushWorker(hostId);
      await sendSubscription(connection, await subscribeToHost(registration, publicKey));
      setStatus('on');
    } catch (failure) {
      setStatus('off');
      setError(failure instanceof Error ? failure.message : String(failure));
    }
  }, [connection, hostId]);

  const disable = useCallback(async () => {
    setError(null);
    setStatus('busy');
    const subscription = await (await findPushRegistration(hostId))?.pushManager.getSubscription();
    try {
      if (subscription) {
        await askResult(connection, { type: 'push.unsubscribe', requestId: randomId(), endpoint: subscription.endpoint });
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    }
    await subscription?.unsubscribe();
    setStatus('off');
  }, [connection, hostId]);

  return { status, error, enable, disable };
}
