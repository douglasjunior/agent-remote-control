import { T, CHUNK, enc, encJson, encText, dec, parseJson, text } from '/proto.js';

const SEND_HIGH = 1024 * 1024;
const SEND_LOW = 256 * 1024;

class PreviewTunnel {
  constructor(dc, iframe, previewOrigin) {
    this.dc = dc; this.iframe = iframe; this.previewOrigin = previewOrigin;
    this.seq = 0; this.reqs = new Map(); this.wss = new Map(); this.widToId = new Map();
    this.q = []; this.dropped = 0; this.accepted = 0; this.maxBuffered = 0;
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = SEND_LOW;
    dc.onbufferedamountlow = () => this.pump();
    dc.onmessage = (e) => this.onFrame(dec(e.data));
    dc.onclose = () => this.failAll('data channel closed');
    window.addEventListener('message', (e) => this.onWindowMessage(e));
  }
  send(f) { this.q.push(f); this.pump(); }
  pump() {
    while (this.q.length && this.dc.bufferedAmount < SEND_HIGH && this.dc.readyState === 'open') {
      this.dc.send(this.q.shift());
      this.maxBuffered = Math.max(this.maxBuffered, this.dc.bufferedAmount);
    }
  }
  failAll(message) {
    for (const r of this.reqs.values()) r.port.postMessage({ t: 'err', message });
    this.reqs.clear();
  }
  onWindowMessage(e) {
    const d = e.data;
    if (d && (d.arcMarker || d.arcBoot)) return; // test marker from the sample app, not part of the protocol
    if (e.origin !== this.previewOrigin || e.source !== this.iframe.contentWindow || !d || d.arcPreview !== 1 || typeof d.t !== 'string') { this.dropped++; return; }
    switch (d.t) {
      case 'fetch': {
        const port = e.ports[0];
        const r = d.req;
        if (!port || !r || typeof r.method !== 'string' || typeof r.path !== 'string' || typeof r.headers !== 'object') { this.dropped++; return; }
        const id = ++this.seq;
        const body = d.body instanceof ArrayBuffer && d.body.byteLength ? new Uint8Array(d.body) : null;
        this.reqs.set(id, { port });
        port.onmessage = (m) => {
          if (m.data.t === 'ack') { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, m.data.bytes); this.send(enc(T.ACK, id, b)); }
          else if (m.data.t === 'cancel') { this.send(enc(T.CANCEL, id)); this.reqs.delete(id); }
        };
        this.send(encJson(T.REQ, id, { method: r.method, path: r.path, headers: r.headers, hasBody: !!body }));
        if (body) {
          for (let o = 0; o < body.length; o += CHUNK) this.send(enc(T.REQ_BODY, id, body.subarray(o, o + CHUNK)));
          this.send(enc(T.REQ_END, id));
        }
        this.accepted++;
        break;
      }
      case 'ws-open': {
        if (typeof d.wid !== 'number' || typeof d.path !== 'string') { this.dropped++; return; }
        const id = ++this.seq;
        this.wss.set(id, d.wid); this.widToId.set(d.wid, id);
        this.send(encJson(T.WS_OPEN, id, { path: d.path, protocols: Array.isArray(d.protocols) ? d.protocols.filter((p) => typeof p === 'string') : [] }));
        this.accepted++;
        break;
      }
      case 'ws-text': { const id = this.widToId.get(d.wid); if (id && typeof d.data === 'string') this.send(encText(T.WS_TEXT, id, d.data)); break; }
      case 'ws-bin': { const id = this.widToId.get(d.wid); if (id && d.data instanceof ArrayBuffer) this.send(enc(T.WS_BIN, id, new Uint8Array(d.data))); break; }
      case 'ws-close': { const id = this.widToId.get(d.wid); if (id) this.send(encJson(T.WS_CLOSE, id, { code: d.code ?? 1000, reason: '' })); break; }
      default: this.dropped++;
    }
  }
  toIframe(msg) { this.iframe.contentWindow?.postMessage({ arcPreview: 1, ...msg }, this.previewOrigin); }
  onFrame(f) {
    const r = this.reqs.get(f.id);
    switch (f.type) {
      case T.RES_HEAD: r?.port.postMessage({ t: 'head', ...parseJson(f.payload) }); break;
      case T.RES_BODY: { const b = f.payload.slice().buffer; r?.port.postMessage({ t: 'chunk', data: b }, [b]); break; }
      case T.RES_END: r?.port.postMessage({ t: 'end' }); this.reqs.delete(f.id); break;
      case T.ERR: r?.port.postMessage({ t: 'err', ...parseJson(f.payload) }); this.reqs.delete(f.id); break;
      case T.WS_OPENED: this.toIframe({ t: 'ws-opened', wid: this.wss.get(f.id), ...parseJson(f.payload) }); break;
      case T.WS_TEXT: this.toIframe({ t: 'ws-text', wid: this.wss.get(f.id), data: text(f.payload) }); break;
      case T.WS_BIN: { const b = f.payload.slice().buffer; this.toIframe({ t: 'ws-bin', wid: this.wss.get(f.id), data: b }); break; }
      case T.WS_CLOSE: this.toIframe({ t: 'ws-close', wid: this.wss.get(f.id), ...parseJson(f.payload) }); break;
    }
  }
}

const log = [];
const waitOpen = (dc) => new Promise((ok, no) => { if (dc.readyState === 'open') ok(); dc.onopen = () => ok(); dc.onerror = (e) => no(e); });

window.arcTest = {
  log,
  async connect() {
    const t0 = performance.now();
    const pc = new RTCPeerConnection({ iceServers: [] });
    window.pc = pc;
    const arc = pc.createDataChannel('arc');
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((ok) => { if (pc.iceGatheringState === 'complete') ok(); pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && ok(); });
    const r = await fetch('/signal/offer', { method: 'POST', body: JSON.stringify({ sdp: pc.localDescription.sdp }) });
    const ans = await r.json();
    await pc.setRemoteDescription({ type: 'answer', sdp: ans.sdp });
    await waitOpen(arc);
    const tArc = performance.now() - t0;
    const echo = await new Promise((ok) => { arc.onmessage = (e) => ok(e.data); arc.send('hello'); });
    const t1 = performance.now();
    const prev = pc.createDataChannel('arc-preview'); // second channel, no renegotiation
    prev.binaryType = 'arraybuffer';
    await waitOpen(prev);
    this.prev = prev; this.arc = arc;
    const candidates = pc.getStats ? [...(await pc.getStats()).values()].filter((s) => s.type === 'candidate-pair' && s.state === 'succeeded').length : -1;
    return { arcOpenMs: Math.round(tArc), echo, previewOpenMs: Math.round(performance.now() - t1), signalling: 'single offer/answer, second channel without renegotiation', succeededPairs: candidates };
  },
  mountIframe(src, previewOrigin) {
    document.getElementById('slot').innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.id = 'preview';
    iframe.setAttribute('allow', '');
    document.getElementById('slot').appendChild(iframe);
    if (previewOrigin) this.tunnel = new PreviewTunnel(this.prev, iframe, previewOrigin);
    window.__readyEpoch = null;
    this.t0 = Date.now();
    iframe.src = src;
    return iframe;
  },
  pingStart(everyMs = 200) {
    this.pings = []; this.pingPhase = (this.pingPhase ?? 0) + 1; this.pingSent ??= new Map(); this.pingN ??= 0;
    this.arc.onmessage = (e) => {
      const m = /^echo:ping:(\d+)$/.exec(e.data); const sent = m && this.pingSent.get(Number(m[1]));
      if (sent && sent.phase === this.pingPhase) this.pings.push(performance.now() - sent.t);
    };
    this.pingTimer = setInterval(() => { const id = ++this.pingN; this.pingSent.set(id, { t: performance.now(), phase: this.pingPhase }); if (this.arc.readyState === 'open') this.arc.send('ping:' + id); }, everyMs);
  },
  pingStop() { clearInterval(this.pingTimer); const p = this.pings ?? []; this.pings = []; return p.map((x) => Math.round(x)); },
  stats() { const t = this.tunnel; return t && { dropped: t.dropped, accepted: t.accepted, maxBuffered: t.maxBuffered, pending: t.reqs.size }; },
};
window.addEventListener('message', (e) => { if (e.data && e.data.arcMarker === 'ready') window.__readyEpoch = e.data.epoch; });
window.addEventListener('message', (e) => { if (e.data && e.data.arcBoot) window.__boot = e.data; });
