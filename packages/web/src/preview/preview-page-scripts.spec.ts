import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';


const read = (name: string) => readFileSync(resolve(import.meta.dirname, `../../public/preview/${name}`), 'utf8');
const APP = 'https://arc.example.com';

type MessageListener = (event: Record<string, unknown>) => void;

function fakeWindow() {
  const listeners: MessageListener[] = [];
  return {
    addEventListener: (_type: string, listener: MessageListener) => listeners.push(listener),
    dispatch: (event: Record<string, unknown>) => listeners.forEach(listener => listener(event)),
  };
}

describe('the relay page script', () => {
  function load(search = `?parent=${encodeURIComponent(APP)}&session=s1`) {
    const win = fakeWindow();
    const parent = { postMessage: rs.fn() };
    const worker: { onmessage?: (event: Record<string, unknown>) => void; register: ReturnType<typeof rs.fn> } = { register: rs.fn(async () => undefined) };
    new Function('window', 'parent', 'location', 'navigator', read('relay.js'))(win, parent, { search }, { serviceWorker: worker });
    return { win, parent, worker };
  }

  it('should stay inactive when the parent query parameter is missing or invalid', () => {
    const missing = load('');
    const badScheme = load('?parent=javascript:alert(1)');
    const withPath = load(`?parent=${encodeURIComponent(`${APP}/extra`)}`);

    expect(missing.worker.register).not.toHaveBeenCalled();
    expect(badScheme.worker.register).not.toHaveBeenCalled();
    expect(withPath.worker.register).not.toHaveBeenCalled();
  });

  const request = (worker: ReturnType<typeof load>['worker'], port: unknown, body: ArrayBuffer | null = null) =>
    worker.onmessage!({ data: { type: 'request', method: 'POST', path: '/x', headers: [['a', 'b']], body }, ports: [port] });
  const fakePort = () => ({ postMessage: rs.fn(), onmessage: undefined as ((event: { data: unknown }) => void) | undefined });

  it('should register the worker and tell the app page it is ready', async () => {
    const { parent, worker } = load();

    await rs.waitFor(() => expect(parent.postMessage).toHaveBeenCalledWith({ arcPreview: 1, type: 'relay.ready' }, APP, []));
    expect(worker.register).toHaveBeenCalledWith('/__arc/sw.js', { scope: '/' });
  });

  it('should acknowledge a request of the worker and pass it to the app page with its body', () => {
    const { parent, worker } = load();
    const port = fakePort();
    const body = new ArrayBuffer(2);

    request(worker, port, body);

    expect(port.postMessage).toHaveBeenCalledWith({ type: 'ack' });
    expect(parent.postMessage).toHaveBeenCalledWith({ arcPreview: 1, type: 'request', id: 'r1', method: 'POST', path: '/x', headers: [['a', 'b']], body }, APP, [body]);
  });

  it('should ignore a message of the worker that is not a request or has no channel', () => {
    const { parent, worker } = load();

    worker.onmessage!({ data: { type: 'other' }, ports: [fakePort()] });
    worker.onmessage!({ data: { type: 'request' }, ports: [] });
    worker.onmessage!({ data: undefined, ports: [] });

    expect(parent.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'request' }), expect.anything(), expect.anything());
  });

  it('should hand the answers of the app page to the request they belong to, and forget it at the end', () => {
    const { win, parent, worker } = load();
    const port = fakePort();
    request(worker, port);
    const chunk = new ArrayBuffer(3);

    win.dispatch({ source: parent, origin: APP, data: { arcPreview: 1, type: 'response.head', id: 'r1', status: 200 } });
    win.dispatch({ source: parent, origin: APP, data: { arcPreview: 1, type: 'response.chunk', id: 'r1', bytes: chunk } });
    win.dispatch({ source: parent, origin: APP, data: { arcPreview: 1, type: 'response.end', id: 'r1' } });
    win.dispatch({ source: parent, origin: APP, data: { arcPreview: 1, type: 'response.chunk', id: 'r1', bytes: new ArrayBuffer(1) } });

    expect(port.postMessage.mock.calls.map(call => (call[0] as { type: string }).type)).toEqual(['ack', 'response.head', 'response.chunk', 'response.end']);
    expect(port.postMessage.mock.calls[2][1]).toEqual([chunk]);
  });

  it('should end a request on an error, and take nothing from another sender', () => {
    const { win, parent, worker } = load();
    const port = fakePort();
    request(worker, port);

    win.dispatch({ source: {}, origin: APP, data: { arcPreview: 1, type: 'response.end', id: 'r1' } });
    win.dispatch({ source: parent, origin: 'https://evil.example.com', data: { arcPreview: 1, type: 'response.end', id: 'r1' } });
    win.dispatch({ source: parent, origin: APP, data: { type: 'response.end', id: 'r1' } });
    win.dispatch({ source: parent, origin: APP, data: { arcPreview: 1, type: 'response.end', id: 'unknown' } });
    win.dispatch({ source: parent, origin: APP, data: { arcPreview: 1, type: 'response.error', id: 'r1', message: 'lost' } });
    win.dispatch({ source: parent, origin: APP, data: { arcPreview: 1, type: 'response.end', id: 'r1' } });

    expect(port.postMessage.mock.calls.map(call => (call[0] as { type: string }).type)).toEqual(['ack', 'response.error']);
  });

  it('should tell the app page when the worker cancels a request, once', () => {
    const { parent, worker } = load();
    const port = fakePort();
    request(worker, port);

    port.onmessage!({ data: { type: 'cancel' } });
    port.onmessage!({ data: { type: 'cancel' } });
    port.onmessage!({ data: undefined });

    expect(parent.postMessage.mock.calls.filter(call => (call[0] as { type: string }).type === 'cancel')).toEqual([[{ arcPreview: 1, type: 'cancel', id: 'r1' }, APP, []]]);
  });
});

describe('the boot page script', () => {
  function load(options: { serviceWorker?: unknown; stored?: string | null; storageThrows?: boolean; pathname?: string } = {}) {
    const body = { append: rs.fn() };
    const document = { createElement: () => ({ style: {} as Record<string, string>, textContent: '' }), body };
    const location = { pathname: options.pathname ?? '/', search: '', reload: rs.fn() };
    const store = new Map<string, string>();
    if (options.stored) {
      store.set('arc-preview-boot:/', options.stored);
    }
    const storage = {
      getItem: (key: string) => {
        if (options.storageThrows) {
          throw new Error('blocked');
        }
        return store.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (options.storageThrows) {
          throw new Error('blocked');
        }
        store.set(key, value);
      },
    };
    rs.stubGlobal('sessionStorage', storage);
    const navigator = 'serviceWorker' in options ? (options.serviceWorker === undefined ? {} : { serviceWorker: options.serviceWorker }) : { serviceWorker: { register: async () => undefined, ready: Promise.resolve() } };
    new Function('document', 'location', 'navigator', read('boot.js'))(document, location, navigator);
    return { body, location, store };
  }
  const said = (body: { append: ReturnType<typeof rs.fn> }) => (body.append.mock.calls[0]?.[0] as { textContent: string } | undefined)?.textContent;

  afterEach(() => {
    rs.unstubAllGlobals();
  });

  it('should register the worker and load the address again, noting when it did', async () => {
    const { location, store } = load();

    await rs.waitFor(() => expect(location.reload).toHaveBeenCalledOnce());
    expect(store.get('arc-preview-boot:/')).toMatch(/^\d+$/);
  });

  it('should load the address again even when the browser blocks storage', async () => {
    const { location } = load({ storageThrows: true });

    await rs.waitFor(() => expect(location.reload).toHaveBeenCalledOnce());
  });

  it('should say so instead of looping when it loaded the address a moment ago', () => {
    const { body, location } = load({ stored: String(Date.now()) });

    expect(said(body)).toContain('did not let its service worker take control');
    expect(location.reload).not.toHaveBeenCalled();
  });

  it('should load again once the last attempt is old', async () => {
    const { location } = load({ stored: String(Date.now() - 60_000) });

    await rs.waitFor(() => expect(location.reload).toHaveBeenCalledOnce());
  });

  it('should say when the browser has no service workers', () => {
    const { body } = load({ serviceWorker: undefined });

    expect(said(body)).toContain('no service workers');
  });

  it('should say when the worker does not register', async () => {
    const { body, location } = load({ serviceWorker: { register: async () => Promise.reject(new Error('refused')), ready: Promise.resolve() } });

    await rs.waitFor(() => expect(said(body)).toContain('did not register'));
    expect(location.reload).not.toHaveBeenCalled();
  });
});

describe('the WebSocket shim script', () => {
  class NativeSocket {
    static instances: NativeSocket[] = [];
    static CONNECTING = 0;
    constructor(readonly url: string | URL, readonly protocols?: string | string[]) {
      NativeSocket.instances.push(this);
    }
  }

  function load(parentOrigin: string | null = APP, session: string | null = 'sess-1') {
    NativeSocket.instances = [];
    const win = Object.assign(fakeWindow(), { WebSocket: NativeSocket as unknown as typeof WebSocket });
    const parent = { postMessage: rs.fn() };
    const attrs = new Map<string, string>();
    if (parentOrigin !== null) {
      attrs.set('data-arc-parent', parentOrigin);
    }
    if (session !== null) {
      attrs.set('data-arc-session', session);
    }
    const scriptTag = { getAttribute: (name: string) => attrs.get(name) ?? null };
    const doc = { currentScript: scriptTag, querySelector: () => scriptTag };
    const controller = { postMessage: rs.fn() };
    const swListeners: Record<string, () => void> = {};
    const nav = {
      serviceWorker: {
        controller,
        addEventListener: (type: string, fn: () => void) => {
          swListeners[type] = fn;
        },
      },
    };
    new Function('window', 'parent', 'location', 'document', 'navigator', read('shim.js'))(
      win,
      parent,
      new URL('https://abc.preview.example.com/page'),
      doc,
      nav,
    );
    const Socket = win.WebSocket as unknown as new (url: string, protocols?: string | string[]) => Record<string, any>;
    const sent = () => parent.postMessage.mock.calls.map(call => call[0] as Record<string, any>);
    const answer = (message: Record<string, unknown>) => win.dispatch({ source: parent, origin: APP, data: { arcPreview: 1, ...message } });
    return { win, parent, Socket, sent, answer, controller, swListeners };
  }

  it('should register its session with the service worker and ignore invalid parent origins', () => {
    const { controller, swListeners } = load(APP, 'sess-42');
    expect(controller.postMessage).toHaveBeenCalledWith({ type: 'client.register', session: 'sess-42' });
    swListeners.controllerchange();
    expect(controller.postMessage).toHaveBeenCalledTimes(2);

    const invalid = load('javascript:alert(1)', null);
    expect(new invalid.Socket('wss://abc.preview.example.com/')).toBeInstanceOf(NativeSocket);
  });

  it('should tunnel a socket to the page own host and leave any other address to the browser', () => {
    const { Socket, sent } = load();

    const own = new Socket('wss://abc.preview.example.com/?token=1', ['vite-hmr']);
    const relative = new Socket('/hmr');
    const foreign = new Socket('wss://other.example.com/socket');
    const invalid = new Socket('ws://[bad');

    expect(own.url).toBe('wss://abc.preview.example.com/?token=1');
    expect(sent()[0]).toEqual({ arcPreview: 1, type: 'socket.open', id: 's1', path: '/?token=1', protocols: ['vite-hmr'] });
    expect(sent()[1]).toMatchObject({ id: 's2', path: '/hmr', protocols: [] });
    expect(relative.readyState).toBe(0);
    expect(foreign).toBeInstanceOf(NativeSocket);
    expect(invalid).toBeInstanceOf(NativeSocket);
    expect((Socket as unknown as typeof WebSocket).CONNECTING).toBe(0);
  });

  it('should open, deliver text and binary messages and close, through the events and the handlers', () => {
    const { Socket, answer } = load();
    const socket = new Socket('ws://abc.preview.example.com/', 'vite-hmr');
    const events: string[] = [];
    socket.onopen = () => events.push('open');
    socket.onmessage = (event: MessageEvent) => events.push(`message:${typeof event.data === 'string' ? event.data : event.data.constructor.name}`);
    socket.onclose = (event: CloseEvent) => events.push(`close:${event.code}:${event.wasClean}`);
    socket.addEventListener('open', () => events.push('listener'));

    answer({ type: 'socket.opened', id: 's1' });
    answer({ type: 'socket.message', id: 's1', binary: false, data: 'hi' });
    answer({ type: 'socket.message', id: 's1', binary: true, data: new ArrayBuffer(1) });
    socket.binaryType = 'arraybuffer';
    answer({ type: 'socket.message', id: 's1', binary: true, data: new ArrayBuffer(1) });
    answer({ type: 'socket.close', id: 's1', code: 1000, reason: '' });
    answer({ type: 'socket.message', id: 's1', binary: false, data: 'late' });

    expect(socket.protocol).toBe('vite-hmr');
    expect(socket.readyState).toBe(3);
    expect(events).toEqual(['open', 'listener', 'message:hi', 'message:Blob', 'message:ArrayBuffer', 'close:1000:true']);
  });

  it('should send text, bytes and blobs once open, and refuse a send while connecting', async () => {
    const { Socket, sent, answer } = load();
    const socket = new Socket('ws://abc.preview.example.com/');
    expect(() => socket.send('early')).toThrow('still connecting');
    answer({ type: 'socket.opened', id: 's1' });

    socket.send('ping');
    socket.send(new Uint8Array([1, 2, 3, 4]).subarray(1, 3));
    socket.send(new ArrayBuffer(2));
    socket.send(new Blob(['ab']));
    await rs.waitFor(() => expect(sent().filter(message => message.type === 'socket.send')).toHaveLength(4));

    const messages = sent().filter(message => message.type === 'socket.send');
    expect(messages[0]).toMatchObject({ binary: false, data: 'ping' });
    expect([...new Uint8Array(messages[1].data)]).toEqual([2, 3]);
    expect(messages[2]).toMatchObject({ binary: true });
    expect(messages[3].data.byteLength).toBe(2);
  });

  it('should close once, ignoring sends afterwards, and report an error for a socket that never opened', () => {
    const { Socket, sent, answer } = load();
    const socket = new Socket('ws://abc.preview.example.com/');
    const failed = new Socket('ws://abc.preview.example.com/');
    const events: string[] = [];
    failed.onerror = () => events.push('error');
    failed.onclose = (event: CloseEvent) => events.push(`close:${event.code}`);

    answer({ type: 'socket.opened', id: 's1' });
    socket.close(4000, 'bye');
    socket.close();
    socket.send('after');
    answer({ type: 'socket.close', id: 's2', code: 1006, reason: '' });

    expect(sent().filter(message => message.type === 'socket.close')).toEqual([{ arcPreview: 1, type: 'socket.close', id: 's1', code: 4000, reason: 'bye' }]);
    expect(sent().some(message => message.type === 'socket.send')).toBe(false);
    expect(events).toEqual(['error', 'close:1006']);
  });

  it('should default the close code and drop messages that do not come from the app page', () => {
    const { win, parent, Socket, sent, answer } = load();
    const socket = new Socket('ws://abc.preview.example.com/');
    answer({ type: 'socket.opened', id: 's1' });

    socket.close();
    win.dispatch({ source: {}, origin: APP, data: { arcPreview: 1, type: 'socket.close', id: 's1', code: 1000, reason: '' } });
    win.dispatch({ source: parent, origin: 'https://evil.example.com', data: { arcPreview: 1, type: 'socket.close', id: 's1', code: 1000, reason: '' } });
    win.dispatch({ source: parent, origin: APP, data: { type: 'socket.close', id: 's1' } });
    answer({ type: 'socket.close', id: 'unknown', code: 1000, reason: '' });
    answer({ type: 'unknown', id: 's1' });

    expect(sent().at(-1)).toMatchObject({ type: 'socket.close', code: 1000, reason: '' });
    expect(socket.readyState).toBe(2);
  });
});
