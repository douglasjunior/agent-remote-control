window.addEventListener('error', (e) => { document.getElementById('bar').append(' ERR ' + e.message); });
window.addEventListener('unhandledrejection', (e) => { document.getElementById('bar').append(' REJ ' + e.reason); });
import '/app.js';
const q = new URLSearchParams(location.search);
const run = q.get('run') ?? String(Date.now());
const CASE = q.get('case') ?? 'basic';
const previewOrigin = q.get('preview');
const CTL = `${location.protocol}//${location.hostname}:4702`;
const status = (s) => { document.getElementById('status').textContent = s; };
let seq = 0;
const post = (stage, data = {}) => fetch(`${CTL}/r`, { method: 'POST', body: JSON.stringify({ run, case: CASE, stage, seq: ++seq, ...data }) }).catch((e) => { document.title = 'POSTFAIL ' + e; document.getElementById('bar').append(' POSTFAIL(' + stage + '): ' + e); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const markers = [];
let ready = null, lastText = null, probeId = 0;
const waiters = [];
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d) return;
  if (d.arcBoot) { markers.push(d); post('boot', { boot: d, from: e.origin }); }
  if (d.arcMarker === 'ready') { ready = d; }
  if (d.arcMarker === 'text') lastText = d;
  for (const w of [...waiters]) w(d);
});
const waitMsg = (pred, ms) => new Promise((ok) => {
  const t = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); ok(null); }, ms);
  const w = (d) => { if (pred(d)) { clearTimeout(t); waiters.splice(waiters.indexOf(w), 1); ok(d); } };
  waiters.push(w);
});
document.addEventListener('visibilitychange', () => post('visibility', { state: document.visibilityState }));
window.addEventListener('pagehide', () => post('pagehide', {}));
window.addEventListener('pageshow', (e) => post('pageshow', { persisted: e.persisted }));

async function hmr(n) {
  n = `${n}-${Date.now()}`;
  const expect = `HMR-VERSION-${n}`;
  const got = waitMsg((d) => (d.arcMarker === 'text' || d.arcMarker === 'ready') && d.text === expect, 15000);
  const t0 = performance.now();
  await fetch(`${CTL}/edit?v=${n}`);
  const r = await got;
  return r ? { ok: true, ms: Math.round(performance.now() - t0) } : { ok: false, text: lastText?.text };
}
async function probe() {
  const id = ++probeId;
  const got = waitMsg((d) => d.arcMarker === 'probe' && d.id === id, 15000);
  document.getElementById('preview').contentWindow.postMessage({ probe: id }, previewOrigin);
  return (await got) ?? { timeout: true };
}
function dcInfo() {
  const t = window.arcTest;
  return { arc: t.arc?.readyState, prev: t.prev?.readyState, pc: window.pc?.connectionState, ice: window.pc?.iceConnectionState };
}

(async () => {
  if (Date.now() - Number(q.get('t') ?? Date.now()) > 15000) { await post('stale-page-ignored', {}); return; }
  await post('start', { ua: navigator.userAgent, href: location.href, secure: isSecureContext, sw: !!navigator.serviceWorker, rtc: typeof RTCPeerConnection, standalone: navigator.standalone ?? null, displayStandalone: matchMedia('(display-mode: standalone)').matches, notification: typeof Notification !== 'undefined' ? Notification.permission : 'absent', pushManager: 'PushManager' in window });
  document.cookie = `arc_strict=1; Domain=${q.get('cookieDomain') ?? location.hostname}; SameSite=Strict; Path=/`;
  try { localStorage.setItem('arc.token', 'SECRET-APP-TOKEN'); } catch (e) { await post('error', { where: 'localStorage', error: String(e) }); }
  let conn;
  try { status('connecting'); conn = await window.arcTest.connect(); await post('connected', { conn }); }
  catch (e) { await post('error', { where: 'connect', error: String(e) }); return; }
  try {
    const stats = [...(await window.pc.getStats()).values()];
    const pair = stats.find((s) => s.type === 'candidate-pair' && s.state === 'succeeded');
    const loc = pair && stats.find((s) => s.id === pair.localCandidateId), rem = pair && stats.find((s) => s.id === pair.remoteCandidateId);
    await post('ice', { pair: pair && { nominated: pair.nominated }, local: loc && { type: loc.candidateType, addr: loc.address ?? loc.ip, proto: loc.protocol }, remote: rem && { type: rem.candidateType, addr: rem.address ?? rem.ip } });
  } catch (e) { await post('error', { where: 'stats', error: String(e) }); }
  const t0 = performance.now();
  const extra = ['fresh', 'via', 'warm'].filter((k) => q.get(k)).map((k) => `&${k}=${q.get(k)}`).join('');
  const iframe = window.arcTest.mountIframe(`${previewOrigin}/__arc/boot.html?app=${encodeURIComponent(location.origin)}${extra}`, previewOrigin);
  if (q.get('via') === 'parent') waitMsg((d) => d.arcBoot === 'registered', 10000).then(() => { iframe.src = previewOrigin + '/'; });
  const r = await waitMsg((d) => d.arcMarker === 'ready', 30000);
  if (!r) { await post('render-timeout', { dc: dcInfo(), tunnel: window.arcTest.stats(), markers }); return; }
  await post('rendered', { ms: Math.round(performance.now() - t0), iso: r.iso, tunnel: window.arcTest.stats(), dc: dcInfo() });
  status('rendered');
  if (CASE === 'hmr' || CASE === 'background') {
    const h = []; for (let i = 1; i <= Number(q.get('edits') ?? 3); i++) { if (i === 3 && q.get('idle')) await sleep(Number(q.get('idle'))); h.push(await hmr(i)); }
    await post('hmr', { runs: h });
    status('hmr done');
  }
  if (CASE === 'background') {
    await post('wait-background', { dc: dcInfo() });
    // the driver sends Safari to the background and back; poll until the page has been hidden and visible again
    let hidden = false, back = false;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') hidden = true; else if (hidden) back = true; });
    for (let i = 0; i < 400 && !back; i++) await sleep(500);
    await sleep(500);
    await post('foregrounded', { hidden, back, dc: dcInfo(), controller: !!navigator.serviceWorker.controller });
    const p = await probe();
    await post('probe-after', { p });
    await post('hmr-fail-diag', { ws: p.ws, vis: p.vis, nav: p.nav });
    await post('hmr-after', { runs: [await hmr(4)], dc: dcInfo() });
    const p2 = await probe();
    await post('probe-after-hmr', { p: p2 && { status: p2.status, ws: p2.ws?.slice(-4) } });
  }
  await post('done', {});
})();
