// Lingua Nest service worker: shows the daily word notification.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    /* ignore bad payloads */
  }
  const title = data.title || 'Lingua Nest';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || 'Your word of the day is ready!',
      icon: '/lingualogo.PNG',
      badge: '/lingualogo.PNG',
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if ('focus' in c) return c.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});