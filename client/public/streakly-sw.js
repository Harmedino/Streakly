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
      data: { streaklyPlanner: true, taskId: payload.taskId },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data;
  if (!data?.streaklyPlanner) return;
  event.notification.close();
  const url = new URL('planner', self.registration.scope);
  if (typeof data.taskId === 'string') url.searchParams.set('task', data.taskId);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = windows.find((window) => window.url.startsWith(self.registration.scope));
      if (client) {
        try {
          const opened = await client.navigate(url.href);
          if (opened) return await opened.focus();
        } catch {
          // The window may have closed since matchAll.
        }
      }
      return self.clients.openWindow(url.href);
    })(),
  );
});
