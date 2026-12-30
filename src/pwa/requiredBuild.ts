declare const __APP_BUILD_VERSION__: string;

let pendingWrites = 0;
let installed = false;
let updating = false;
const settled = new Set<() => void>();

/** An update must not abandon an order submission or retry it automatically. */
export function trackStoreWrites() {
  const original = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const write = url.origin === location.origin && url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(method);
    if (write) pendingWrites++;
    const finish = () => {
      if (write && --pendingWrites === 0) { settled.forEach(resolve => resolve()); settled.clear(); }
    };
    try {
      const response = await original(input, init);
      if (write) void response.clone().arrayBuffer().catch(() => undefined).finally(() => window.setTimeout(finish, 200));
      return response;
    } catch (error) { finish(); throw error; }
  }) as typeof fetch;
}

export function requiredBuildChecker(options: {
  current: string;
  fetchVersion: () => Promise<string>;
  state: (state: 'checking' | 'updating' | 'offline' | null) => void;
  update: (version: string) => Promise<void>;
}) {
  let busy = false;
  let verified = false;
  let target = '';
  return async (foreground = false) => {
    if (busy) return;
    busy = true;
    if (!verified || foreground) options.state('checking');
    try {
      const version = await options.fetchVersion();
      if (!version) throw Error('Missing build version');
      if (version === options.current && !target) { verified = true; options.state(null); }
      else {
        target = version;
        options.state('updating');
        await options.update(version);
      }
    } catch { options.state('offline'); }
    finally { busy = false; }
  };
}

export function startRequiredBuildUpdates(native = false) {
  if (installed) return;
  installed = true;
  // An installed APK has a bundled release and is updated through Android,
  // not by comparing its bundle with a web deployment identifier.
  if (native || typeof __APP_BUILD_VERSION__ !== 'string' || import.meta.env.DEV) return;
  trackStoreWrites();
  navigator.serviceWorker?.addEventListener('message', event => {
    if (event.data?.type !== 'ALLSHOP_WORKER_UPGRADE' || !event.ports[0]) return;
    const port = event.ports[0];
    if (event.data.version === __APP_BUILD_VERSION__) { port.postMessage('current'); return; }
    port.postMessage('handling');
    updating = true;
    document.documentElement.dataset.requiredUpdate = 'updating';
    const message = document.getElementById('store-update-message');
    if (message) message.textContent = 'A atualizar a loja automaticamente…';
    window.dispatchEvent(new Event('allshop:before-update'));
    void (async () => {
      if (pendingWrites) await new Promise<void>(resolve => settled.add(resolve));
      port.postMessage('ready');
    })();
  });
  const messages = {
    checking: 'A verificar a versão da loja…',
    updating: 'A atualizar a loja automaticamente…',
    offline: 'É necessária ligação à internet para abrir a versão atual da loja. A ligação será verificada automaticamente.',
  };
  const check = requiredBuildChecker({
    current: __APP_BUILD_VERSION__,
    fetchVersion: async () => {
      if (!navigator.onLine) throw Error('Offline');
      const response = await fetch(`/admin-build.json?check=${Date.now()}`, { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(10000) });
      if (!response.ok) throw Error('Build check failed');
      const data = await response.json();
      if (!navigator.onLine) throw Error('Offline');
      return typeof data.version === 'string' ? data.version : '';
    },
    state: state => {
      if (updating && state !== 'updating') return;
      if (state) document.documentElement.dataset.requiredUpdate = state;
      else delete document.documentElement.dataset.requiredUpdate;
      const message = document.getElementById('store-update-message');
      if (message && state) message.textContent = messages[state];
    },
    update: async version => {
      if (updating) return;
      updating = true;
      window.dispatchEvent(new Event('allshop:before-update'));
      if (pendingWrites) await new Promise<void>(resolve => settled.add(resolve));
      // A stale CDN/HTML must not cause an endless reload loop. Stay blocked
      // and recheck automatically instead of exposing an old checkout.
      let prior: { version?: string; at?: number } = {};
      try { prior = JSON.parse(sessionStorage.getItem('allshop-required-reload') || '{}'); } catch { /* Optional guard. */ }
      if (prior?.version === version && Date.now() - Number(prior.at) < 30000) { updating = false; return; }
      try { sessionStorage.setItem('allshop-required-reload', JSON.stringify({ version, at: Date.now() })); } catch { /* Storage may be disabled. */ }
      if ('serviceWorker' in navigator) {
        const registration = await navigator.serviceWorker.getRegistration().catch(() => undefined);
        await registration?.update().catch(() => undefined);
        registration?.waiting?.postMessage({ type: 'SKIP_WAITING' });
      }
      window.location.reload();
    },
  });
  const foreground = () => { if (document.visibilityState !== 'hidden') void check(true); };
  window.addEventListener('focus', foreground);
  window.addEventListener('pageshow', foreground);
  window.addEventListener('online', foreground);
  window.addEventListener('offline', () => void check(true));
  document.addEventListener('visibilitychange', foreground);
  window.setInterval(() => void check(), 30000);
  void check(true);
}
