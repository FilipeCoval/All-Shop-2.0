// Store update lifecycle. A durable marker also works when
// the browser stops/restarts a worker between installation and activation.
const UPDATE_STATE_CACHE = 'allshop-worker-update-state';
const updateStateUrl = new URL('/__worker-upgrade__?scope=' + encodeURIComponent(self.registration.scope), self.location.origin).href;
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(UPDATE_STATE_CACHE);
    await cache.put(updateStateUrl, new Response(self.registration.active ? 'upgrade' : 'first'));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(UPDATE_STATE_CACHE);
    const upgrade = (await (await cache.match(updateStateUrl))?.text()) === 'upgrade';
    await cache.delete(updateStateUrl);
    await self.clients.claim();
    if (!upgrade) return;
    let version = '';
    try {
      const response = await fetch('/admin-build.json?worker=' + Date.now(), { cache: 'no-store' });
      if (response.ok) version = (await response.json()).version || '';
    } catch { /* Older clients still migrate when version metadata is unavailable. */ }
    // This also migrates tabs running the previous, manual-update client.
    // Navigations consult the server, so they cannot return the old shell online.
    const clients = await self.clients.matchAll({ type: 'window' });
    await Promise.allSettled(clients.map(async client => {
      // New clients acknowledge only after a submitted order has completed.
      // Legacy clients do not understand this message and migrate automatically.
      const shouldNavigate = await new Promise(resolve => {
        const channel = new MessageChannel();
        const fallback = setTimeout(() => resolve(true), 1500);
        channel.port1.onmessage = event => {
          if (event.data === 'handling') clearTimeout(fallback);
          if (event.data === 'ready' || event.data === 'current') { clearTimeout(fallback); channel.port1.close(); resolve(event.data !== 'current'); }
        };
        client.postMessage({ type: 'ALLSHOP_WORKER_UPGRADE', version }, [channel.port2]);
      });
      if (!shouldNavigate) return;
      // Do not await navigation inside activate: its fetch waits for activation
      // to finish, which would otherwise deadlock both the worker and the page.
      void client.navigate(client.url).catch(() => undefined);
    }));
  })());
});
