// Runs inside the preview document: relays SW fetches to the parent and shims the HMR WebSocket.
(() => {
  const APP = new URL(document.currentScript.src).searchParams.get('app');
  if (parent === window || !APP) return;
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.type !== 'arc-fetch') return;
    parent.postMessage({ arcPreview: 1, t: 'fetch', req: d.req, body: d.body }, APP, [...e.ports, ...(d.body ? [d.body] : [])]);
  });
  navigator.serviceWorker.startMessages?.();

  const wsLog = (window.__wsLog = []);
  const note = (ev, x) => wsLog.push({ at: Date.now(), ev, ...x });
  const Native = window.WebSocket;
  const sockets = new Map();
  let nextWid = 1;
  class ArcWebSocket extends EventTarget {
    constructor(url, protocols) {
      super();
      const u = new URL(url, location.href);
      this.url = u.href; this.readyState = 0; this.protocol = ''; this.extensions = ''; this.bufferedAmount = 0; this.binaryType = 'blob';
      this.wid = nextWid++;
      sockets.set(this.wid, this);
      parent.postMessage({ arcPreview: 1, t: 'ws-open', wid: this.wid, path: u.pathname + u.search, protocols: [].concat(protocols ?? []) }, APP);
    }
    send(data) {
      if (typeof data === 'string') parent.postMessage({ arcPreview: 1, t: 'ws-text', wid: this.wid, data }, APP);
      else { const b = data instanceof ArrayBuffer ? data.slice(0) : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength); parent.postMessage({ arcPreview: 1, t: 'ws-bin', wid: this.wid, data: b }, APP, [b]); }
    }
    close(code = 1000) { if (this.readyState >= 2) return; this.readyState = 2; parent.postMessage({ arcPreview: 1, t: 'ws-close', wid: this.wid, code }, APP); }
    _fire(ev) { note(ev.type, { wid: this.wid, code: ev.code, data: ev.type === 'message' ? String(ev.data).slice(0, 60) : undefined }); this.dispatchEvent(ev); const h = this['on' + ev.type]; if (typeof h === 'function') h.call(this, ev); }
  }
  Object.assign(ArcWebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== parent || e.origin !== APP || !d || d.arcPreview !== 1) return;
    const s = sockets.get(d.wid);
    if (!s) return;
    if (d.t === 'ws-opened') { s.readyState = 1; s.protocol = d.protocol || ''; s._fire(new Event('open')); }
    else if (d.t === 'ws-text') s._fire(new MessageEvent('message', { data: d.data }));
    else if (d.t === 'ws-bin') s._fire(new MessageEvent('message', { data: s.binaryType === 'arraybuffer' ? d.data : new Blob([d.data]) }));
    else if (d.t === 'ws-close') { s.readyState = 3; sockets.delete(d.wid); s._fire(new CloseEvent('close', { code: d.code, reason: d.reason ?? '', wasClean: d.code === 1000 })); }
  });
  window.WebSocket = new Proxy(Native, {
    construct(target, args) {
      const protos = [].concat(args[1] ?? []);
      return protos.includes('vite-hmr') ? new ArcWebSocket(args[0], args[1]) : Reflect.construct(target, args);
    },
  });
  window.__arcShim = true;
})();
