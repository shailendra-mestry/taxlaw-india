const CACHE_NAME = 'taxlaw-india-v2.4.0-1796751730';

const PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './corpus_manifest.json',
  './src/app.js',
  './src/db.js',
  './src/engines.js',
  './src/icons.js',
  './src/motion.js',
  './src/parser.js',
  './src/storage.js',
  './src/tools_ui.js',
  './vendor/sql-wasm.js',
  './vendor/sql-wasm.wasm',
  './assets/taxlaw.db',
  './assets/fonts/space_grotesk_regular.ttf',
  './assets/fonts/space_grotesk_medium.ttf',
  './assets/fonts/space_grotesk_semibold.ttf',
  './assets/fonts/space_grotesk_bold.ttf',
  './assets/fonts/plus_jakarta_sans_regular.ttf',
  './assets/fonts/plus_jakarta_sans_medium.ttf',
  './assets/fonts/plus_jakarta_sans_semibold.ttf',
  './assets/fonts/plus_jakarta_sans_bold.ttf',
  './assets/fonts/inter_regular.ttf',
  './assets/fonts/inter_medium.ttf',
  './assets/fonts/inter_semibold.ttf',
  './assets/fonts/inter_bold.ttf',
  './assets/fonts/lexend_regular.ttf',
  './assets/fonts/lexend_medium.ttf',
  './assets/fonts/lexend_semibold.ttf',
  './assets/fonts/lexend_bold.ttf',
  './assets/fonts/literata_regular.ttf',
  './assets/fonts/literata_medium.ttf',
  './assets/fonts/literata_semibold.ttf',
  './assets/fonts/literata_bold.ttf',
  './assets/icons/icon.svg',
  './assets/icons/apple-touch-icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  const isCodeOrShell = /\.(?:html|js|mjs|css|json)$/.test(reqUrl.pathname) || reqUrl.pathname.endsWith('/');
  if (isCodeOrShell) {
    event.respondWith(
      fetch(new Request(event.request.url, { cache: 'no-cache' })).then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return resp;
      }).catch(() => caches.match(event.request, { ignoreSearch: true }).then((c) => c || caches.match('./index.html')))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((resp) => {
        if (resp && resp.status === 200 && resp.type === 'basic') {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return resp;
      }).catch(() => caches.match('./index.html'));
    })
  );
});
