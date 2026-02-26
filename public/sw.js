// ═══════════════════════════════════════════════════
// TGmoji — Service Worker (Cache-First Offline)
// Caches all app assets for full offline use
// ═══════════════════════════════════════════════════

const CACHE_VERSION = 'tgmoji-v2.2';

const APP_ASSETS = [
    '/',
    '/index.html',
    '/app.js',
    '/converter.js',
    '/gif.worker.js',
    '/style.css',
    '/manifest.json'
];

const CDN_ASSETS = [
    'https://cdn.jsdelivr.net/npm/jszip@3/dist/jszip.min.js',
    'https://cdn.jsdelivr.net/npm/gif.js@0.2.0/dist/gif.js',
    'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap'
];

// ── Install: pre-cache all app assets ──
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_VERSION).then(async (cache) => {
            // Cache local assets first (must succeed)
            await cache.addAll(APP_ASSETS);
            // Cache CDN assets (best-effort, don't fail on network issues)
            for (const url of CDN_ASSETS) {
                try {
                    await cache.add(url);
                } catch (e) {
                    console.warn(`SW: Could not cache ${url}`, e);
                }
            }
        })
    );
    self.skipWaiting();
});

// ── Activate: clean up old caches ──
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

// ── Fetch: cache-first for app, network-first for external ──
self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Only handle GET requests
    if (event.request.method !== 'GET') return;

    // Cache-first for same-origin assets
    if (url.origin === self.location.origin) {
        event.respondWith(
            caches.match(event.request).then((cached) =>
                cached || fetch(event.request).then((response) => {
                    // Cache new assets dynamically
                    if (response.ok) {
                        const clone = response.clone();
                        caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone));
                    }
                    return response;
                })
            )
        );
        return;
    }

    // Network-first for CDN/external (fonts, JSZip, gif.js)
    event.respondWith(
        fetch(event.request)
            .then((response) => {
                if (response.ok) {
                    const clone = response.clone();
                    caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone));
                }
                return response;
            })
            .catch(() => caches.match(event.request))
    );
});
