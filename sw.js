/* Mon QG — Service Worker
 * - Coquille de l'app (HTML/CSS/JS/icônes) : « stale-while-revalidate » → démarrage instantané, même hors ligne.
 * - donnees.json : « network-first » → toujours la version la plus fraîche, la copie en cache sert hors ligne.
 * Pensez à incrémenter VERSION quand vous modifiez index.html, styles.css ou app.js.
 */
const VERSION = 'monqg-v3';
const COQUILLE = [
  './', 'index.html', 'styles.css', 'app.js', 'manifest.json',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((cles) => Promise.all(cles.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (url.pathname.endsWith('/donnees.json')) {
    // network-first ; la clé de cache ignore le paramètre anti-cache ?t=
    e.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res.ok) { const copie = res.clone(); caches.open(VERSION).then((c) => c.put('donnees.json', copie)); }
          return res;
        })
        .catch(() => caches.match('donnees.json').then((r) => r || new Response('hors ligne', { status: 503 })))
    );
    return;
  }

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cache) => {
      const reseau = fetch(req)
        .then((res) => {
          if (res.ok) { const copie = res.clone(); caches.open(VERSION).then((c) => c.put(req, copie)); }
          return res;
        })
        .catch(() => cache || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
      return cache || reseau;
    })
  );
});
