/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute, PrecacheFallbackPlugin, type PrecacheEntry } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkOnly } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<PrecacheEntry | string> };

// Register navigation BEFORE precaching: even /index.html must use the current
// server HTML online. Only the store shell falls back offline; real product,
// category, admin, API and unknown URLs retain their server status and content.
registerRoute(({ request, url }) => request.mode === 'navigate' && url.origin === self.location.origin &&
  (url.pathname === '/' || url.pathname === '/index.html'), new NetworkOnly({
  fetchOptions: { cache: 'no-store' },
  plugins: [new PrecacheFallbackPlugin({ fallbackURL: '/index.html' })],
}));

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(({ request }) => request.destination === 'image', new CacheFirst({
  cacheName: 'allshop-images',
  plugins: [new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60 }),
    new CacheableResponsePlugin({ statuses: [0, 200] })],
}));

// No automatic takeover/reload of open forms. Installed PWAs activate a waiting
// worker explicitly; normal browser pages get fresh HTML on their next visit.
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
