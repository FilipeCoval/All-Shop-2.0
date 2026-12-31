/// <reference lib="webworker" />
import { precacheAndRoute, PrecacheFallbackPlugin, type PrecacheEntry } from 'workbox-precaching';
import { setCacheNameDetails } from 'workbox-core';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkOnly } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<PrecacheEntry | string> };
importScripts('/automatic-worker.js');
const manifest = self.__WB_MANIFEST;
const entry = manifest.map(item => typeof item === 'string' ? item : item.url).find(url => /assets\/loja-/.test(url)) || 'shell';
setCacheNameDetails({ prefix: 'allshop-store', precache: entry.replace(/[^A-Za-z0-9_-]/g, '_') });

// Register navigation BEFORE precaching: even /index.html must use the current
// server HTML online. Only the store shell falls back offline; real product,
// category, admin, API and unknown URLs retain their server status and content.
registerRoute(({ request, url }) => request.mode === 'navigate' && url.origin === self.location.origin &&
  (url.pathname === '/' || url.pathname === '/index.html'), new NetworkOnly({
  fetchOptions: { cache: 'no-store' },
  plugins: [new PrecacheFallbackPlugin({ fallbackURL: '/index.html' })],
}));

precacheAndRoute(manifest);
// Old tabs can still request a previous, content-hashed lazy chunk while a
// different tab has activated the new worker. Keep their versioned assets.
registerRoute(({ request, url }) => url.origin === self.location.origin && request.method === 'GET'
  && /^\/assets\/.+[-.][A-Za-z0-9_-]{8,}\.(?:js|css)$/.test(url.pathname), async ({ request }) =>
  (await caches.match(request, { ignoreSearch: true })) || fetch(request));
registerRoute(({ request }) => request.destination === 'image', new CacheFirst({
  cacheName: 'allshop-images',
  plugins: [new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60 }),
    new CacheableResponsePlugin({ statuses: [0, 200] })],
}));

// Compatibility with clients from the previous release.
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
