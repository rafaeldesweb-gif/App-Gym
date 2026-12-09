const cacheName = 'app-gym-public-v1';
const shell = '/';
const publicAsset = /^\/(?:assets\/[\w.-]+\.(?:js|css|woff2)|icons\/[\w.-]+\.png|media\/[\w.-]+\.(?:webp|vtt)|manifest\.webmanifest)$/;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.add(shell)));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('app-gym-public-') && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (url.pathname === shell && response.ok) {
          const cache = await caches.open(cacheName);
          await cache.put(shell, response.clone());
        }
        return response;
      } catch {
        return await caches.match(shell) ?? Response.error();
      }
    })());
  } else if (publicAsset.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
      return response;
    })());
  }
});

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('App-Gym', {
    body: 'Tienes un aviso nuevo en tu bandeja.',
    icon: '/icons/icon-192.png',
    tag: 'app-gym-notice',
    data: '/app/avisos'
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = new URL('/app/avisos', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const window = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (window) {
      await window.navigate(target);
      await window.focus();
    } else await self.clients.openWindow(target);
  })());
});
