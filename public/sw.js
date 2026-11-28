// Exists so the panel can be installed as an app. No offline cache: the data must be live.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// A click on the unanswered-lead notification brings the panel's contact list to the front.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const isPanel = (w) => new URL(w.url).pathname.startsWith('/painel');
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).pathname === '/painel') || windows.find(isPanel);
      if (!open) return self.clients.openWindow('/painel');
      return open.focus().then((w) => (new URL(w.url).pathname === '/painel' ? w : w.navigate('/painel').catch(() => self.clients.openWindow('/painel'))));
    }),
  );
});
