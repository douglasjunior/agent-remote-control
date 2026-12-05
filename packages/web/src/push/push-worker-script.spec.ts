import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';


const script = readFileSync(resolve(import.meta.dirname, '../../public/push-sw.js'), 'utf8');
const HOST = '0123456789abcdef0123';

type Listener = (event: Record<string, unknown>) => void;

function loadWorker(scope: string, { cached, languages = ['en-US'], cacheFails = false }: { cached?: string; languages?: string[]; cacheFails?: boolean } = {}) {
  const listeners = new Map<string, Listener>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const windows: { url: string; focus: ReturnType<typeof rs.fn>; navigate: ReturnType<typeof rs.fn>; postMessage: ReturnType<typeof rs.fn> }[] = [];
  const opened: string[] = [];
  const subscribed: unknown[] = [];
  const worker = {
    navigator: { languages, language: languages[0] },
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
    skipWaiting: rs.fn(),
    registration: {
      scope,
      showNotification: async (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
      },
      pushManager: { subscribe: async (options: unknown) => subscribed.push(options) },
    },
    clients: {
      matchAll: async () => windows,
      openWindow: async (url: string) => opened.push(url),
    },
  };
  const caches = {
    open: async () => {
      if (cacheFails) {
        throw new Error('denied');
      }
      return { match: async () => (cached === undefined ? undefined : new Response(cached)) };
    },
  };
  new Function('self', 'caches', script)(worker, caches);
  const dispatch = async (type: string, event: Record<string, unknown>) => {
    let work: Promise<unknown> = Promise.resolve();
    listeners.get(type)!({ ...event, waitUntil: (promise: Promise<unknown>) => (work = promise) });
    await work;
  };
  const window = (url: string) => {
    const client = { url, focus: rs.fn(async () => undefined), navigate: rs.fn(async () => undefined), postMessage: rs.fn() };
    windows.push(client);
    return client;
  };
  return { worker, dispatch, shown, windows, window, opened, subscribed };
}

const payload = (value: unknown) => ({ data: { json: () => value } });
const click = (conversationId?: string) => ({ notification: { close: rs.fn(), data: conversationId ? { conversationId } : undefined } });

describe('push service worker script', () => {
  it('should skip waiting when it installs', async () => {
    const { worker, dispatch } = loadWorker(`https://arc.example/push/${HOST}/`);

    await dispatch('install', {});

    expect(worker.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('should show a question from its type, collapsing the repeats of a conversation by tag', async () => {
    const { dispatch, shown } = loadWorker(`https://arc.example/push/${HOST}/`);

    await dispatch('push', payload({ type: 'question', conversationId: 'web-1' }));

    expect(shown).toEqual([
      {
        title: 'An agent has a question',
        options: expect.objectContaining({ body: 'Open the conversation to answer it.', tag: 'question:web-1', renotify: true, data: { conversationId: 'web-1' } }),
      },
    ]);
  });

  it.each([
    ['setup', 'An agent cannot start'],
    ['login', 'An agent needs you to log in'],
    ['quota', 'An agent hit its usage limit'],
    ['failed', 'An agent stopped with an error'],
  ])('should show why an agent stopped for a %s push', async (type, title) => {
    const { dispatch, shown } = loadWorker(`https://arc.example/push/${HOST}/`);

    await dispatch('push', payload({ type, conversationId: 'web-3' }));

    expect(shown[0]).toMatchObject({ title, options: { tag: `${type}:web-3` } });
  });

  it('should show a finished turn', async () => {
    const { dispatch, shown } = loadWorker(`https://arc.example/push/${HOST}/`);

    await dispatch('push', payload({ type: 'turn', conversationId: 'web-2' }));

    expect(shown[0]).toMatchObject({ title: 'The agents finished', options: { tag: 'turn:web-2' } });
  });

  it.each([
    ['pt', 'Um agente tem uma pergunta', 'Abra a conversa para responder.'],
    ['es', 'Un agente tiene una pregunta', 'Abre la conversación para responder.'],
  ])('should write the notification in the language the page saved: %s', async (cached, title, body) => {
    const { dispatch, shown } = loadWorker(`https://arc.example/push/${HOST}/`, { cached });

    await dispatch('push', payload({ type: 'question', conversationId: 'web-1' }));

    expect(shown[0]).toMatchObject({ title, options: { body } });
  });

  it('should use the language of the browser until a page saves one, and English for a language it lacks', async () => {
    const browser = loadWorker(`https://arc.example/push/${HOST}/`, { languages: ['fr-FR', 'es-MX'] });
    const unknown = loadWorker(`https://arc.example/push/${HOST}/`, { languages: ['de'] });

    await browser.dispatch('push', payload({ type: 'turn', conversationId: 'web-1' }));
    await unknown.dispatch('push', payload({ type: 'turn', conversationId: 'web-1' }));

    expect(browser.shown[0].title).toBe('Los agentes terminaron');
    expect(unknown.shown[0].title).toBe('The agents finished');
  });

  it('should treat the names of object prototype members as an unknown language and an unknown type', async () => {
    const { dispatch, shown } = loadWorker(`https://arc.example/push/${HOST}/`, { cached: 'constructor', languages: ['pt-BR'] });

    await dispatch('push', payload({ type: 'toString', conversationId: 'web-1' }));

    expect(shown[0]).toMatchObject({ title: 'Agent Remote Control', options: { body: 'Algo precisa da sua atenção.' } });
  });

  it('should fall back to the language of the browser when the cache cannot be read', async () => {
    const { dispatch, shown } = loadWorker(`https://arc.example/push/${HOST}/`, { languages: ['pt-BR'], cacheFails: true });

    await dispatch('push', payload({ type: 'turn', conversationId: 'web-1' }));

    expect(shown[0].title).toBe('Os agentes terminaram');
  });

  it.each([
    ['a push without data', {}],
    ['a payload that is not JSON', { data: { json: () => { throw new SyntaxError('bad'); } } }],
    ['a type it does not know', payload({ type: 'future', conversationId: 5 })],
  ])('should still show a generic notification for %s', async (_label, event) => {
    const { dispatch, shown } = loadWorker(`https://arc.example/push/${HOST}/`);

    await dispatch('push', event);

    expect(shown).toEqual([
      {
        title: 'Agent Remote Control',
        options: expect.objectContaining({ body: 'Something needs your attention.', data: { conversationId: undefined } }),
      },
    ]);
  });

  it('should open the conversation of the host in a new window when none is open', async () => {
    const { dispatch, opened } = loadWorker(`https://arc.example/push/${HOST}/`);
    const event = click('web 1');

    await dispatch('notificationclick', event);

    expect(event.notification.close).toHaveBeenCalled();
    expect(opened).toEqual([`/i/${HOST}/c/web%201`]);
  });

  it('should focus and navigate a window of the same host, leaving the windows of other hosts alone', async () => {
    const { dispatch, window, opened } = loadWorker(`https://arc.example/push/${HOST}/`);
    const other = window('https://arc.example/i/ffffffffffffffffffff/c/web-1');
    const same = window(`https://arc.example/i/${HOST}/settings`);

    await dispatch('notificationclick', click('web-1'));

    expect(same.focus).toHaveBeenCalled();
    expect(same.navigate).toHaveBeenCalledWith(`/i/${HOST}/c/web-1`);
    expect(other.focus).not.toHaveBeenCalled();
    expect(opened).toEqual([]);
  });

  it('should open a new window when the open one cannot be navigated', async () => {
    const { dispatch, window, opened } = loadWorker(`https://arc.example/push/${HOST}/`);
    window(`https://arc.example/i/${HOST}/`).navigate.mockRejectedValue(new TypeError('not controlled'));

    await dispatch('notificationclick', click('web-1'));

    expect(opened).toEqual([`/i/${HOST}/c/web-1`]);
  });

  it('should open the app root of a host when the notification names no conversation, and use no instance path locally', async () => {
    const hosted = loadWorker(`https://arc.example/push/${HOST}/`);
    await hosted.dispatch('notificationclick', click());
    const local = loadWorker('http://localhost:5173/push/local/');
    local.window('http://localhost:5173/c/web-9');
    await local.dispatch('notificationclick', click('web-1'));

    expect(hosted.opened).toEqual([`/i/${HOST}/`]);
    expect(local.windows[0].navigate).toHaveBeenCalledWith('/c/web-1');
  });

  it('should take a new subscription with the same options and tell the open pages when the browser lost it', async () => {
    const { dispatch, window, subscribed } = loadWorker(`https://arc.example/push/${HOST}/`);
    const page = window(`https://arc.example/i/${HOST}/`);
    const options = { userVisibleOnly: true, applicationServerKey: new Uint8Array([4]) };

    await dispatch('pushsubscriptionchange', { oldSubscription: { options } });

    expect(subscribed).toEqual([options]);
    expect(page.postMessage).toHaveBeenCalledWith({ type: 'arc.push.subscription-changed' });
  });

  it('should only tell the pages when the browser already gave a new subscription, or when it cannot subscribe again', async () => {
    const { worker, dispatch, window, subscribed } = loadWorker(`https://arc.example/push/${HOST}/`);
    const page = window(`https://arc.example/i/${HOST}/`);

    await dispatch('pushsubscriptionchange', { newSubscription: {}, oldSubscription: { options: {} } });
    worker.registration.pushManager.subscribe = async () => {
      throw new DOMException('denied', 'NotAllowedError');
    };
    await dispatch('pushsubscriptionchange', { oldSubscription: { options: {} } });

    expect(subscribed).toEqual([]);
    expect(page.postMessage).toHaveBeenCalledTimes(2);
  });
});
