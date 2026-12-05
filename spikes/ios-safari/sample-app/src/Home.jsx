import { useEffect, useState } from 'react';
import { label } from './label.js';
const attempt = (fn) => { try { return { ok: true, value: String(fn()) }; } catch (e) { return { ok: false, error: e.name + ': ' + e.message }; } };
export default function Home() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const iso = {
      parentLocalStorage: attempt(() => parent.localStorage.getItem('arc.token')),
      parentDocument: attempt(() => parent.document.title),
      ownToken: localStorage.getItem('arc.token'),
      cookie: document.cookie,
      controller: !!navigator.serviceWorker?.controller,
      origin: location.origin,
    };
    parent.postMessage({ arcMarker: 'ready', text: document.getElementById('hmr-text').textContent, epoch: performance.timeOrigin + performance.now(), iso }, '*');
    const watch = new MutationObserver(() => parent.postMessage({ arcMarker: 'text', text: document.getElementById('hmr-text').textContent, at: Date.now() }, '*'));
    watch.observe(document.getElementById('hmr-text'), { childList: true, characterData: true, subtree: true });
    const onMsg = async (e) => {
      if (e.data?.probe) {
        try { const r = await fetch('/src/label.js?probe=' + Date.now()); const t = await r.text(); parent.postMessage({ arcMarker: 'probe', id: e.data.probe, status: r.status, bytes: t.length, controller: !!navigator.serviceWorker?.controller, ws: window.__wsLog, vis: document.visibilityState, nav: performance.getEntriesByType('navigation')[0]?.type }, '*'); }
        catch (err) { parent.postMessage({ arcMarker: 'probe', id: e.data.probe, error: String(err) }, '*'); }
      }
    };
    window.addEventListener('message', onMsg);
  }, []);
  return <div style={{ font: '16px sans-serif', padding: 8 }}><h1 id="hmr-text">{label}</h1><button onClick={() => setN(n + 1)}>Clicked {n}</button></div>;
}
