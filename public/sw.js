const C = 'bipbbip-v4';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(['/', '/manifest.webmanifest', '/icon-192.png']).catch(() => {}))); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== C) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match('/'))));
});

/* Push: always show exactly one notification (a push with no notification shown gets the subscription revoked by Chrome / Safari). */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'Bipbbip';
  e.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: d.body || '', icon: '/icon-192.png', badge: '/badge-96.png', tag: d.tag || 'bipbbip', renotify: true,
      vibrate: d.kind === 'match' ? [40, 110, 70, 450, 40, 110, 70, 450, 40, 110, 70] : d.kind === 'near' ? [40, 110, 70, 450, 40, 110, 70, 450, 40, 110, 70] : [40, 110, 70, 450, 40, 110, 70], requireInteraction: d.kind === 'near' || d.kind === 'match',
      data: { url: d.url || '/' },
    });
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    list.forEach((c) => c.postMessage({ type: 'bip-push', kind: d.kind }));
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if ('focus' in c) {
        await c.focus();
        // the app opens the exact screen itself (no reload); navigate is the fallback
        c.postMessage({ type: 'open', url });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => l.forEach((c) => c.postMessage({ type: 'resubscribe' }))));
});
