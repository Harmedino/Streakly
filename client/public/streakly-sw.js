importScripts('./ngsw-worker.js');

self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  if (payload?.plannerReminder !== true || typeof payload.title !== 'string') return;
  event.waitUntil(
    self.registration.showNotification('Streakly planner', {
      body: payload.title,
      tag: payload.tag,
      icon: './icons/icon-192.png',
      data: { streaklyPlanner: true },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  if (!event.notification.data?.streaklyPlanner) return;
  event.notification.close();
  event.waitUntil(self.clients.openWindow(new URL('planner', self.registration.scope).href));
});
