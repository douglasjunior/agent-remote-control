/* global window, parent, location, document */

// Injected by the service worker into the HTML of a preview. Service workers do not see WebSocket connections, so the
// page's own sockets to its dev server (hot reload) go through the app page, which carries them over the preview
// connection. A socket to any other address stays a real one.
(() => {
  function parseOrigin(value) {
    if (!value) {
      return null;
    }
    try {
      const url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value ? url.origin : null;
    } catch {
      return null;
    }
  }

  const script = typeof document !== 'undefined' ? (document.currentScript || document.querySelector('script[data-arc-parent]')) : null;
  const APP_ORIGIN = parseOrigin(script?.getAttribute?.('data-arc-parent') ?? null);
  if (!APP_ORIGIN) {
    return;
  }

  const sessionId = script?.getAttribute?.('data-arc-session') ?? null;
  if (sessionId && typeof navigator !== 'undefined' && navigator.serviceWorker) {
    const registerSession = () => navigator.serviceWorker.controller?.postMessage({ type: 'client.register', session: sessionId });
    registerSession();
    navigator.serviceWorker.addEventListener?.('controllerchange', registerSession);
  }

  const NativeWebSocket = window.WebSocket;
  const sockets = new Map();
  let counter = 0;

  function toApp(message, transfer) {
    parent.postMessage({ arcPreview: 1, ...message }, APP_ORIGIN, transfer ?? []);
  }

  window.addEventListener('message', (event) => {
    const message = event.data;
    if (event.source !== parent || event.origin !== APP_ORIGIN || message?.arcPreview !== 1) {
      return;
    }
    sockets.get(message.id)?.receive(message);
  });

  class TunnelSocket extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    CONNECTING = 0;
    OPEN = 1;
    CLOSING = 2;
    CLOSED = 3;
    binaryType = 'blob';
    bufferedAmount = 0;
    extensions = '';
    protocol = '';
    readyState = 0;
    onopen = null;
    onmessage = null;
    onerror = null;
    onclose = null;

    constructor(url, protocols) {
      super();
      this.url = new URL(url, location.href).href;
      counter += 1;
      this.id = `s${counter}`;
      sockets.set(this.id, this);
      this.requested = typeof protocols === 'string' ? [protocols] : [...(protocols ?? [])];
      const target = new URL(this.url);
      toApp({ type: 'socket.open', id: this.id, path: target.pathname + target.search, protocols: this.requested });
    }

    send(data) {
      if (this.readyState === 0) {
        throw new DOMException('The socket is still connecting', 'InvalidStateError');
      }
      if (this.readyState !== 1) {
        return;
      }
      if (typeof data === 'string') {
        toApp({ type: 'socket.send', id: this.id, binary: false, data });
      } else if (data instanceof Blob) {
        data.arrayBuffer().then(bytes => this.readyState === 1 && toApp({ type: 'socket.send', id: this.id, binary: true, data: bytes }, [bytes]));
      } else {
        const bytes = ArrayBuffer.isView(data) ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data.slice(0);
        toApp({ type: 'socket.send', id: this.id, binary: true, data: bytes }, [bytes]);
      }
    }

    close(code, reason) {
      if (this.readyState >= 2) {
        return;
      }
      this.readyState = 2;
      toApp({ type: 'socket.close', id: this.id, code: code ?? 1000, reason: reason ?? '' });
    }

    receive(message) {
      if (message.type === 'socket.opened') {
        this.readyState = 1;
        this.protocol = this.requested[0] ?? '';
        this.emit(new Event('open'));
      } else if (message.type === 'socket.message') {
        const data = message.binary ? (this.binaryType === 'arraybuffer' ? message.data : new Blob([message.data])) : message.data;
        this.emit(new MessageEvent('message', { data, origin: location.origin }));
      } else if (message.type === 'socket.close') {
        sockets.delete(this.id);
        const wasOpen = this.readyState === 1;
        this.readyState = 3;
        if (!wasOpen && message.code === 1006) {
          this.emit(new Event('error'));
        }
        this.emit(new CloseEvent('close', { code: message.code, reason: message.reason, wasClean: message.code === 1000 }));
      }
    }

    emit(event) {
      this[`on${event.type}`]?.call(this, event);
      this.dispatchEvent(event);
    }
  }

  window.WebSocket = new Proxy(NativeWebSocket, {
    construct(target, args, newTarget) {
      const [url, protocols] = args;
      let address;
      try {
        address = new URL(url, location.href);
      } catch {
        return Reflect.construct(target, args, newTarget);
      }
      const own = ['ws:', 'wss:', 'http:', 'https:'].includes(address.protocol) && address.host === location.host;
      return own ? new TunnelSocket(address.href, protocols) : Reflect.construct(target, args, newTarget);
    },
  });
})();
