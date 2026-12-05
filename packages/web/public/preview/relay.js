/* global window, parent, location */

// The relay page of a preview origin. The service worker cannot reach the app page, so it sends each request to this page,
// which stays loaded in a hidden frame and passes it to its parent, the app page, and the answer back on the request's own
// channel. It accepts messages only from its parent at the origin given in the `parent` query parameter.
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

  const APP_ORIGIN = parseOrigin(new URLSearchParams(location.search).get('parent'));
  if (!APP_ORIGIN) {
    return;
  }

  const routes = new Map();
  let counter = 0;

  function toApp(message, transfer) {
    parent.postMessage({ arcPreview: 1, ...message }, APP_ORIGIN, transfer ?? []);
  }

  navigator.serviceWorker.onmessage = (event) => {
    const message = event.data;
    const [port] = event.ports;
    if (message?.type !== 'request' || !port) {
      return;
    }
    port.postMessage({ type: 'ack' });
    counter += 1;
    const id = `r${counter}`;
    routes.set(id, port);
    port.onmessage = (answer) => {
      if (answer.data?.type === 'cancel' && routes.delete(id)) {
        toApp({ type: 'cancel', id });
      }
    };
    toApp({ type: 'request', id, method: message.method, path: message.path, headers: message.headers, body: message.body }, message.body ? [message.body] : []);
  };

  window.addEventListener('message', (event) => {
    const message = event.data;
    if (event.source !== parent || event.origin !== APP_ORIGIN || message?.arcPreview !== 1) {
      return;
    }
    const port = routes.get(message.id);
    if (!port) {
      return;
    }
    port.postMessage(message, message.type === 'response.chunk' ? [message.bytes] : []);
    if (message.type === 'response.end' || message.type === 'response.error') {
      routes.delete(message.id);
    }
  });

  navigator.serviceWorker.register('/__arc/sw.js', { scope: '/' }).finally(() => toApp({ type: 'relay.ready' }));
})();
