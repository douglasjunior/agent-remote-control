/* global self */

// The push service worker of one host. The page registers this script once per host, with the scope
// `/push/<instance id>/` (`/push/local/` for a build that serves the page itself), and that scope names the host.
const ICON = '/icons/icon-192.png';

const TEXTS = {
  question: { title: 'An agent has a question', body: 'Open the conversation to answer it.' },
  turn: { title: 'The agents finished', body: 'Open the conversation to see the result.' },
  setup: { title: 'An agent cannot start', body: 'Open the conversation to see what its CLI needs.' },
  login: { title: 'An agent needs you to log in', body: 'Open the conversation to log the agent in again.' },
  quota: { title: 'An agent hit its usage limit', body: 'Open the conversation to see when it can go on.' },
  failed: { title: 'An agent stopped with an error', body: 'Open the conversation to see what happened.' },
  other: { title: 'Agent Remote Control', body: 'Something needs your attention.' },
};

// The path the app is served under for this host: `/i/<instance id>` on the hosted web app, nothing otherwise.
function appBase() {
  const id = new URL(self.registration.scope).pathname.split('/')[2];
  return id === 'local' ? '' : `/i/${id}`;
}

function parsePayload(data) {
  try {
    const { type, conversationId } = data.json();
    return { type, conversationId: typeof conversationId === 'string' ? conversationId : undefined };
  } catch {
    return { type: 'other', conversationId: undefined };
  }
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('push', (event) => {
  const { type, conversationId } = event.data ? parsePayload(event.data) : { type: 'other', conversationId: undefined };
  const text = TEXTS[type] ?? TEXTS.other;
  event.waitUntil(self.registration.showNotification(text.title, {
    body: text.body,
    icon: ICON,
    tag: `${type}:${conversationId ?? ''}`,
    renotify: true,
    data: { conversationId },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { conversationId } = event.notification.data ?? {};
  const base = appBase();
  const url = conversationId ? `${base}/c/${encodeURIComponent(conversationId)}` : `${base}/`;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find(client => base === '' || new URL(client.url).pathname.startsWith(`${base}/`));
    if (open) {
      try {
        await open.focus();
        await open.navigate(url);
        return;
      } catch {
        // A window this worker does not control cannot be navigated; a new one opens instead.
      }
    }
    await self.clients.openWindow(url);
  })());
});

// The browser replaced or lost the subscription: take a new one with the same options and tell the open pages, which
// send it to the host. A page that is closed sends it on its next connection.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    if (!event.newSubscription && event.oldSubscription) {
      try {
        await self.registration.pushManager.subscribe(event.oldSubscription.options);
      } catch {
        // The page subscribes again when the user next opens it.
      }
    }
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach(client => client.postMessage({ type: 'arc.push.subscription-changed' }));
  })());
});
