self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Keep network-only for private authenticated pages & signed R2 media.
self.addEventListener('fetch', () => {});

// Push notification hook for Phase 4 managed agent alerts.
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'ShopForMe';
  const options = {
    body: data.body || 'An update is ready in your wardrobe.',
    icon: '/icon.svg',
    badge: '/icon.svg',
    data: { url: data.url || '/inbox' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';
  event.waitUntil(self.clients.openWindow(targetUrl));
});
