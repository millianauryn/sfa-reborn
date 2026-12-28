// SFA Reborn web push: shows notifications and focuses the app on click.
self.addEventListener('push', (event) => {
  let payload = { title: 'SFA Reborn', body: '', url: '/' };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch { /* non-JSON payload: keep defaults */ }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/favicon.svg',
      data: { url: payload.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          if ('navigate' in client) await client.navigate(url).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
