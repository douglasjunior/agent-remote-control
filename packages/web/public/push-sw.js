/* global self, caches */

// The push service worker of one host. The page registers this script once per host, with the scope
// `/push/<instance id>/` (`/push/local/` for a build that serves the page itself), and that scope names the host.
const ICON = '/icons/icon-192.png';

// The pages keep the language of the interface in this cache (`packages/web-app/src/i18n/push-language.ts`), where the
// worker reads it at each push; the language of the browser applies until a page has written one.
const LANGUAGE_CACHE = 'arc-language';
const LANGUAGE_KEY = '/arc-language';

const TEXTS = {
  en: {
    question: { title: 'An agent has a question', body: 'Open the conversation to answer it.' },
    turn: { title: 'The agents finished', body: 'Open the conversation to see the result.' },
    setup: { title: 'An agent cannot start', body: 'Open the conversation to see what its CLI needs.' },
    login: { title: 'An agent needs you to log in', body: 'Open the conversation to log the agent in again.' },
    quota: { title: 'An agent hit its usage limit', body: 'Open the conversation to see when it can go on.' },
    failed: { title: 'An agent stopped with an error', body: 'Open the conversation to see what happened.' },
    other: { title: 'Agent Remote Control', body: 'Something needs your attention.' },
  },
  pt: {
    question: { title: 'Um agente tem uma pergunta', body: 'Abra a conversa para responder.' },
    turn: { title: 'Os agentes terminaram', body: 'Abra a conversa para ver o resultado.' },
    setup: { title: 'Um agente não consegue iniciar', body: 'Abra a conversa para ver o que a CLI dele precisa.' },
    login: { title: 'Um agente precisa que você faça login', body: 'Abra a conversa para entrar com o agente de novo.' },
    quota: { title: 'Um agente atingiu o limite de uso', body: 'Abra a conversa para ver quando ele pode continuar.' },
    failed: { title: 'Um agente parou com um erro', body: 'Abra a conversa para ver o que aconteceu.' },
    other: { title: 'Agent Remote Control', body: 'Algo precisa da sua atenção.' },
  },
  es: {
    question: { title: 'Un agente tiene una pregunta', body: 'Abre la conversación para responder.' },
    turn: { title: 'Los agentes terminaron', body: 'Abre la conversación para ver el resultado.' },
    setup: { title: 'Un agente no puede iniciar', body: 'Abre la conversación para ver qué necesita su CLI.' },
    login: { title: 'Un agente necesita que inicies sesión', body: 'Abre la conversación para volver a iniciar sesión con el agente.' },
    quota: { title: 'Un agente alcanzó su límite de uso', body: 'Abre la conversación para ver cuándo puede continuar.' },
    failed: { title: 'Un agente se detuvo con un error', body: 'Abre la conversación para ver qué pasó.' },
    other: { title: 'Agent Remote Control', body: 'Algo necesita tu atención.' },
  },
};

function languageOf(tag) {
  const code = String(tag ?? '').trim().toLowerCase().split(/[-_.]/)[0];
  return Object.hasOwn(TEXTS, code) ? code : undefined;
}

async function currentLanguage() {
  try {
    const answer = await (await caches.open(LANGUAGE_CACHE)).match(LANGUAGE_KEY);
    const saved = languageOf(answer && await answer.text());
    if (saved) {
      return saved;
    }
  } catch {
    // Without the cache the language of the browser applies.
  }
  return (self.navigator.languages ?? [self.navigator.language]).map(languageOf).find(Boolean) ?? 'en';
}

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
  event.waitUntil((async () => {
    const texts = TEXTS[await currentLanguage()];
    const text = Object.hasOwn(texts, type) ? texts[type] : texts.other;
    await self.registration.showNotification(text.title, {
      body: text.body,
      icon: ICON,
      tag: `${type}:${conversationId ?? ''}`,
      renotify: true,
      data: { conversationId },
    });
  })());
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
