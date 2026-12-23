/**
 * Service worker: offline support for the app shell.
 *
 * Scope is the directory this file is served from, so it works unchanged
 * under the /news---app/ path on GitHub Pages. All precache entries are
 * relative for the same reason.
 *
 * Policy:
 *   - App shell (HTML/CSS/JS/icons): cache-first, revalidated in the
 *     background, so a repeat visit paints without touching the network.
 *   - Feed gateways: never cached here. Article data has its own
 *     freshness-aware cache in src/core/cache.js, and duplicating it would
 *     only risk serving stale news with no staleness signal.
 *   - Publisher images: ignored, so we neither bloat storage nor act as a
 *     redistribution cache for other people's media.
 */

const VERSION = 'v2.0.0';
const SHELL_CACHE = `amn-shell-${VERSION}`;

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/css/base.css',
  './assets/css/components.css',
  './assets/icons/icon.svg',
  './src/main.js',
  './src/app.js',
  './src/config.js',
  './src/core/cache.js',
  './src/core/classify.js',
  './src/core/feedService.js',
  './src/core/normalize.js',
  './src/core/providers.js',
  './src/core/search.js',
  './src/core/store.js',
  './src/ui/card.js',
  './src/ui/icons.js',
  './src/ui/panel.js',
  './src/ui/reader.js',
  './src/util/dom.js',
  './src/util/time.js',
  './src/util/url.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // addAll is atomic: one 404 would discard the whole install, so add
    // entries individually and tolerate a missing optional file.
    await Promise.all(SHELL.map((url) => cache.add(url).catch(() => undefined)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((key) => key.startsWith('amn-shell-') && key !== SHELL_CACHE)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Only ever handle our own origin. Feed gateways and publisher image CDNs
  // go straight to the network, untouched.
  if (url.origin !== self.location.origin) return;

  // A navigation always resolves to the app shell, so a deep hash link still
  // opens offline.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        return await fetch(request);
      } catch {
        const cache = await caches.open(SHELL_CACHE);
        return (await cache.match('./index.html'))
          || (await cache.match('./'))
          || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const cached = await cache.match(request, { ignoreSearch: false });

    const network = fetch(request).then((response) => {
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    }).catch(() => undefined);

    // Stale-while-revalidate.
    return cached || (await network) || Response.error();
  })());
});
