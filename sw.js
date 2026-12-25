// Siegeworks service worker: only for "it's your turn" pings from the match server (no caching, no offline).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  e.waitUntil(self.registration.showNotification('Siegeworks', {
    body: "It's your turn.", icon: 'art/cards/leader_bb.jpg', badge: 'art/cards/leader_bb.jpg', tag: 'siegeworks-turn', renotify: true,
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) { c.navigate?.(self.registration.scope); return c.focus(); }
    return self.clients.openWindow(self.registration.scope);
  }));
});
