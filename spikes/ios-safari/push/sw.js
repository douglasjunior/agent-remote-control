self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  const d = event.data ? event.data.json() : { title: 'ARC', body: '(empty)' };
  event.waitUntil((async () => {
    await fetch('/log', { method: 'POST', body: JSON.stringify({ event: 'push', at: Date.now(), d }) }).catch(() => {});
    await self.registration.showNotification(d.title, { body: d.body, tag: 'arc' });
  })());
});
