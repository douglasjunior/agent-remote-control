self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  const text = event.data ? event.data.text() : '';
  const msg = { scope: self.registration.scope, len: text.length, head: text.slice(0, 40) };
  const m = text.match(/\d{13}/); const sentAt = m ? Number(m[0]) : null;
  event.waitUntil((async () => {
    await fetch('/sw-event', { method: 'POST', body: JSON.stringify({ ...msg, sentAt }) });
    const cs = await self.clients.matchAll({ includeUncontrolled: true });
    cs.forEach(c => c.postMessage(msg));
    await self.registration.showNotification('Agent Remote Control', { body: text.slice(0, 80), tag: 'arc' });
  })());
});
