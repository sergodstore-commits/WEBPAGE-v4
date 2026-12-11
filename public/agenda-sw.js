/* Private pages, API responses and photos are NEVER cached by this worker. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.mode === 'navigate' &&
    url.origin === self.location.origin &&
    url.pathname === '/admin/agenda'
  )
    event.respondWith(
      fetch(event.request).catch(
        () =>
          new Response(
            '<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mi agenda</title><body style="background:#101a26;color:#ecf3fa;font:18px system-ui;padding:48px 24px"><h1>Tu agenda está protegida</h1><p>Conéctate a internet para consultar los datos y guardar cambios.</p><a href="/admin/agenda" style="color:#74e3ef">Volver a abrir</a></body></html>',
            {
              status: 503,
              headers: {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'private, no-store',
              },
            },
          ),
      ),
    );
});
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data.json();
  } catch {}
  event.waitUntil(
    self.registration.showNotification('Agenda SERGOD', {
      body: 'Tienes un recordatorio. Abre tu agenda para verlo.',
      icon: '/brand/favicon-192.png',
      badge: '/brand/favicon-192.png',
      tag: typeof data.tag === 'string' ? data.tag : 'agenda',
      data: { url: '/admin/agenda' },
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const client = clients.find((c) => new URL(c.url).pathname === '/admin/agenda');
      if (client) return client.focus();
      return self.clients.openWindow('/admin/agenda');
    }),
  );
});
