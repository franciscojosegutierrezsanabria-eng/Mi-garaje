const CACHE_VERSION = 'mi-garaje-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      // Cacheamos cada archivo por separado para que una posible redirección
      // de ./index.html -> ./ en Netlify/Cloudflare no rompa la instalación.
      await Promise.allSettled(
        APP_SHELL.map((url) =>
          fetch(url, { cache: 'no-cache' }).then((res) => {
            if (res.ok && res.type === 'basic') {
              return cache.put(url, res);
            }
          })
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Solo interceptamos peticiones GET del mismo origen.
  // IndexedDB, Web Crypto y copias locales nunca pasan por el Service Worker.
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Nunca cachear sw.js para detectar actualizaciones automáticamente.
  if (url.pathname.endsWith('/sw.js')) return;

  // Navegación (abrir la app): red primero, copia offline si no hay cobertura.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const c1 = res.clone();
            const c2 = res.clone();
            caches.open(CACHE_VERSION).then((cache) => {
              cache.put('./', c1);
              cache.put('./index.html', c2);
            });
          }
          return res;
        })
        .catch(async () => {
          const cached =
            (await caches.match(req)) ||
            (await caches.match('./')) ||
            (await caches.match('./index.html'));
          return cached || Response.error();
        })
    );
    return;
  }

  // Archivos estáticos (manifest, iconos): caché primero y si falta, red.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});
