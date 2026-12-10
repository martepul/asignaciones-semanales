const VERSION = 'v5';
const CACHE = `asignaciones-${VERSION}`;

const ARCHIVOS = [
  './',
  './index.html',
  './css/style.css',
  './css/tema-meetgen.css',
  './css/layout-refresh.css',
  './js/script.js?v=5',
  './manifest.webmanifest',
  './icons/favicon.ico',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.23/jspdf.plugin.autotable.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(ARCHIVOS.map((url) => cache.add(url).catch(() => {})))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  const esMio = url.origin === self.location.origin;
  const esCDN = url.hostname === 'cdnjs.cloudflare.com';
  if (!esMio && !esCDN) return;

  if (esCDN) {
    event.respondWith(
      caches.match(event.request).then((hit) => hit || fetch(event.request).then((response) => {
        const copia = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copia));
        return response;
      }))
    );
    return;
  }

  event.respondWith(
    fetch(event.request).then((response) => {
      const copia = response.clone();
      caches.open(CACHE).then((cache) => cache.put(event.request, copia));
      return response;
    }).catch(() => caches.match(event.request).then((hit) => hit || caches.match('./index.html')))
  );
});
