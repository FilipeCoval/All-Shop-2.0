// Activation never waits for a page, a form or an API request.
// New clients own the decision to activate/reload at a safe moment.
const lastAnnouncement = new Map();
const versionNow = async () => {
  try {
    const response = await fetch('/admin-build.json?worker=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    const data = response.ok ? await response.json() : null;
    return typeof data?.version === 'string' ? data.version : '';
  } catch { return ''; }
};
function announce(client, version) {
  if (!version || Date.now() - (lastAnnouncement.get(client.id) || 0) < 10000) return;
  lastAnnouncement.set(client.id, Date.now());
  client.postMessage({ type: 'ALLSHOP_UPDATE_READY', version });
  // Compatibility rescue for the previous release's stuck overlay. It saves
  // the checkout draft and replies only after its submitted request completes.
  // No timeout ever forces navigation of an unresponsive/unknown old client.
  const channel = new MessageChannel();
  const timer = setTimeout(() => channel.port1.close(), 120000);
  channel.port1.onmessage = event => {
    if (event.data === 'current') { clearTimeout(timer); channel.port1.close(); }
    if (event.data === 'ready') {
      clearTimeout(timer); channel.port1.close();
      void client.navigate(client.url).catch(() => undefined);
    }
  };
  client.postMessage({ type: 'ALLSHOP_WORKER_UPGRADE', version }, [channel.port2]);
}
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    const version = await versionNow();
    for (const client of await self.clients.matchAll({ type: 'window' })) announce(client, version);
  })());
});
self.addEventListener('fetch', event => {
  if (!event.clientId || new URL(event.request.url).pathname !== '/admin-build.json') return;
  event.waitUntil((async () => {
    const client = await self.clients.get(event.clientId);
    if (client && Date.now() - (lastAnnouncement.get(client.id) || 0) >= 10000) announce(client, await versionNow());
  })());
});
