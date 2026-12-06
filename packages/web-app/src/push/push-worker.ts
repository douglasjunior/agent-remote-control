import { instanceIdFromPath } from '@agent-remote-control/protocol/remote-link';


/** Served with `Service-Worker-Allowed: /push/`, so a registration can take the scope of a host under it. */
export const PUSH_WORKER_URL = '/push-sw.js';

/** Sent by the worker to the open pages when the browser replaced the subscription. */
export const SUBSCRIPTION_CHANGED = 'arc.push.subscription-changed';

/** The host the page reaches: its instance id on the hosted web app, `local` on a build that serves the page itself. */
export function pushHostId(pathname: string): string {
  return instanceIdFromPath(pathname) ?? 'local';
}

/** One registration per host: it holds a single subscription, bound to a single key. */
export function pushScope(hostId: string): string {
  return `/push/${hostId}/`;
}

export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** The registration of the host, with a subscription or not; `undefined` before the user chose to be notified. */
export function findPushRegistration(hostId: string): Promise<ServiceWorkerRegistration | undefined> {
  return navigator.serviceWorker.getRegistration(pushScope(hostId));
}

/**
 * Registers the worker for the host and waits until it is active. `navigator.serviceWorker.ready` never resolves for
 * this scope, which controls no page, so the wait is on the registration itself.
 */
export async function registerPushWorker(hostId: string): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(PUSH_WORKER_URL, { scope: pushScope(hostId) });
  const worker = registration.installing ?? registration.waiting;
  if (!registration.active && worker) {
    await new Promise<void>((resolve) => {
      const check = () => {
        if (registration.active) {
          worker.removeEventListener('statechange', check);
          resolve();
        }
      };
      worker.addEventListener('statechange', check);
    });
  }
  return registration;
}

function decodeKey(publicKey: string): Uint8Array<ArrayBuffer> {
  const padded = publicKey.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(publicKey.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
}

function sameKey(subscription: PushSubscription, publicKey: string): boolean {
  const held = subscription.options.applicationServerKey;
  if (!held) {
    return false;
  }
  const expected = decodeKey(publicKey);
  const actual = new Uint8Array(held);
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index]);
}

/**
 * The subscription of the registration bound to the host's key. One bound to another key (the host created a new pair)
 * is dropped first, since a registration takes a single key.
 */
export async function subscribeToHost(registration: ServiceWorkerRegistration, publicKey: string): Promise<PushSubscription> {
  const held = await registration.pushManager.getSubscription();
  if (held && sameKey(held, publicKey)) {
    return held;
  }
  await held?.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) });
}
