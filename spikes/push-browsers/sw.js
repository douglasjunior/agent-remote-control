self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  const text = event.data ? event.data.text() : '';
  let sentAt = null;
  try { sentAt = JSON.parse(text).sentAt ?? null; } catch { /* payload not JSON */ }
  const msg = { scope: self.registration.scope, len: text.length, sentAt };
  event.waitUntil((async () => {
    await fetch('/sw-event', { method: 'POST', body: JSON.stringify(msg) });
    const cs = await self.clients.matchAll({ includeUncontrolled: true });
    cs.forEach(c => c.postMessage(msg));
    await self.registration.showNotification('Agent Remote Control', { body: 'spike', tag: 'arc' });
  })());
});
