// Shows notifications, also while the app is closed. A newer iPhone shows them by itself, from the same message
// (event.notification is set then), and does so as long as we stay out of its way.
self.addEventListener('push', (event) => {
  if (event.notification || !event.data) return;
  const { title, navigate, app_badge: waiting, ...rest } = event.data.json().notification;
  event.waitUntil(
    Promise.allSettled([
      self.registration.showNotification(title, { ...rest, renotify: true, data: navigate, icon: '/icon-180.png' }),
      self.navigator.setAppBadge?.(Number(waiting)),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(show(event.notification.data));
});

async function show(address) {
  const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (!page) return self.clients.openWindow(address);
  page.postMessage({ show: address });
  await page.focus();
}
