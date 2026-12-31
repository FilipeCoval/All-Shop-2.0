declare const __APP_BUILD_VERSION__: string;

let installed = false;
let pendingWrites = 0;
let lastActivity = Date.now();
let changeSequence = 0;
const holds = new Set<string>();
const dirty = new Map<Element, { baseline: string; changed: number }>();
let wake = () => {};

export function setStoreUpdateHold(key: string, held: boolean) {
  if (held) holds.add(key); else holds.delete(key);
  lastActivity = Date.now();
  wake();
}
const editable = (node: unknown): node is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement => node instanceof Element && node.matches('input:not([type=hidden]):not([type=button]):not([type=submit]),textarea,select,[contenteditable=true]');
const valueOf = (node: Element) => node instanceof HTMLInputElement && ['checkbox', 'radio'].includes(node.type) ? String(node.checked) : 'value' in node ? String(node.value) : node.textContent || '';

function watchInteraction() {
  document.addEventListener('focusin', event => { if (editable(event.target) && !event.target.closest('[data-store-checkout]') && !dirty.has(event.target)) dirty.set(event.target, { baseline: valueOf(event.target), changed: 0 }); });
  const changed = (event: Event) => {
    lastActivity = Date.now();
    if (!editable(event.target) || event.target.closest('[data-store-checkout]')) return;
    const record = dirty.get(event.target) || { baseline: 'defaultValue' in event.target ? String(event.target.defaultValue) : '', changed: 0 };
    record.changed = valueOf(event.target) === record.baseline ? 0 : ++changeSequence;
    dirty.set(event.target, record);
  };
  document.addEventListener('input', changed, true);
  document.addEventListener('change', changed, true);
  document.addEventListener('reset', event => { for (const node of dirty.keys()) if (event.target instanceof Element && event.target.contains(node)) dirty.delete(node); });
  for (const name of ['pointerdown', 'keydown', 'scroll']) document.addEventListener(name, () => { lastActivity = Date.now(); }, { passive: true, capture: true });
}
export function storeUpdateIsSafe() {
  for (const node of dirty.keys()) if (!node.isConnected || !node.getClientRects().length) dirty.delete(node);
  return navigator.onLine && document.visibilityState !== 'hidden' && !pendingWrites && !holds.size
    && ![...dirty.values()].some(record => record.changed > 0) && !editable(document.activeElement) && Date.now() - lastActivity >= 2000;
}

/** Observe writes; never retry, cancel or replay the customer's request. */
export function trackStoreWrites() {
  const original = window.fetch.bind(window);
  let submitted: { form: Element; at: number } | null = null;
  document.addEventListener('submit', event => { if (event.target instanceof Element) submitted = { form: event.target, at: Date.now() }; }, true);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const write = url.origin === location.origin && url.pathname.startsWith('/api/') && !['GET', 'HEAD', 'OPTIONS'].includes(method);
    const started = Date.now();
    const submittedSequence = changeSequence;
    const form = submitted && started - submitted.at < 5000 ? submitted.form : null;
    if (write) pendingWrites++;
    const finish = (ok: boolean) => {
      if (!write) return;
      pendingWrites--; lastActivity = Date.now();
      if (ok && form) for (const [node, record] of dirty) if (form.contains(node) && record.changed <= submittedSequence) dirty.delete(node);
      wake();
    };
    try {
      const response = await original(input, init);
      if (write) {
        try { void response.clone().arrayBuffer().then(() => response.ok, () => false).then(ok => window.setTimeout(() => finish(ok), 200)); }
        catch { window.setTimeout(() => finish(false), 200); }
      }
      return response;
    } catch (error) { finish(false); throw error; }
  }) as typeof fetch;
}

export function withDeadline<T>(promise: Promise<T>, milliseconds = 10000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Update preparation timed out')), milliseconds);
    promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
}

export function createBackgroundUpdates(options: {
  current: string; version: () => Promise<string>; prepare: (version: string) => Promise<boolean>;
  safe: () => boolean; apply: (version: string) => Promise<boolean | void>; now?: () => number;
}) {
  let checking = false, preparing = false, applying = false, pending = '', prepared = '', failure = '';
  let lastPrepare = 0, lastApply = 0;
  const now = options.now || Date.now;
  const tick = async (checkVersion = true) => {
    if (checking || preparing || applying) return;
    try {
      if (checkVersion) {
        checking = true;
        let version: string;
        try { version = await withDeadline(options.version()); } finally { checking = false; }
        if (!version) throw Error('Invalid build metadata');
        if (version === options.current) { pending = ''; prepared = ''; failure = ''; return; }
        if (pending !== version) { pending = version; prepared = ''; lastPrepare = 0; lastApply = 0; }
      }
      if (!pending) return;
      if (prepared !== pending && (lastPrepare === 0 || now() - lastPrepare >= 10000)) {
        preparing = true; lastPrepare = now();
        try { if (await withDeadline(options.prepare(pending), 15000)) prepared = pending; } finally { preparing = false; }
      }
      if (prepared !== pending || !options.safe() || (lastApply && now() - lastApply < 120000)) return;
      applying = true;
      try {
        // Reconfirm after preparation: stale metadata/rollback must not trigger a reload.
        const latest = await withDeadline(options.version());
        if (latest !== pending) { pending = latest === options.current ? '' : latest; prepared = ''; return; }
        if (!options.safe()) return;
        if (await withDeadline(options.apply(pending), 10000) !== false) lastApply = now();
      } finally { applying = false; }
      failure = '';
    } catch (error) {
      checking = preparing = applying = false;
      failure = error instanceof Error ? error.message : 'Update unavailable';
      // Keep using the current page; retry silently. Never mask the interface.
    }
  };
  return { tick, state: () => ({ pending, prepared, checking, preparing, applying, failure }) };
}

async function latestBundleAvailable(version: string) {
  const response = await fetch('/?update-check=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(6000) });
  if (!response.ok) return false;
  const html = await response.text();
  const paths = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/(?:loja|pwaClient)-[^" ]+\.js)"/g)].map(match => match[1]))];
  if (!paths.length) return false;
  const bundles = await Promise.all(paths.map(async path => {
    const result = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    return result.ok ? result.text() : '';
  }));
  return bundles.some(bundle => bundle.includes(version));
}

export function startRequiredBuildUpdates(native = false) {
  if (installed) return;
  installed = true;
  delete document.documentElement.dataset.requiredUpdate;
  if (native || typeof __APP_BUILD_VERSION__ !== 'string' || import.meta.env.DEV) return;
  watchInteraction(); trackStoreWrites();
  const updates = createBackgroundUpdates({
    current: __APP_BUILD_VERSION__,
    version: async () => {
      if (!navigator.onLine) throw Error('Offline');
      const response = await fetch('/admin-build.json?check=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw Error('Build metadata unavailable');
      const data = await response.json();
      return typeof data.version === 'string' ? data.version : '';
    },
    prepare: async version => {
      if ('serviceWorker' in navigator) {
        const registration = await withDeadline(navigator.serviceWorker.getRegistration(), 3000);
        if (registration) await withDeadline(registration.update(), 6000);
      }
      return latestBundleAvailable(version);
    },
    safe: storeUpdateIsSafe,
    apply: async version => {
      const registration = 'serviceWorker' in navigator ? await withDeadline(navigator.serviceWorker.getRegistration(), 3000) : undefined;
      if (registration?.installing) return false;
      if (registration?.waiting) {
        await new Promise<void>(resolve => {
          const done = () => { navigator.serviceWorker.removeEventListener('controllerchange', done); clearTimeout(timer); resolve(); };
          const timer = window.setTimeout(done, 4000);
          navigator.serviceWorker.addEventListener('controllerchange', done);
          registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
        });
      }
      if (!storeUpdateIsSafe()) return false;
      let previous: { version?: string; at?: number } = {};
      try { previous = JSON.parse(sessionStorage.getItem('allshop-background-reload') || '{}'); } catch { /* Optional guard. */ }
      if (previous.version === version && Date.now() - Number(previous.at) < 120000) return false;
      try { sessionStorage.setItem('allshop-background-reload', JSON.stringify({ version, at: Date.now() })); } catch { /* Optional guard. */ }
      window.dispatchEvent(new Event('allshop:before-update'));
      window.location.reload();
      return true;
    },
  });
  wake = () => { void updates.tick(false); };
  navigator.serviceWorker?.addEventListener('message', event => {
    if (event.data?.type === 'ALLSHOP_WORKER_UPGRADE' && event.ports[0]) {
      // A previous worker must not navigate a new client without its safety checks.
      event.ports[0].postMessage('current');
      void updates.tick();
    } else if (event.data?.type === 'ALLSHOP_UPDATE_READY') void updates.tick();
  });
  window.addEventListener('allshop:update-available', () => void updates.tick());
  for (const name of ['focus', 'pageshow', 'online']) window.addEventListener(name, () => void updates.tick());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void updates.tick(); });
  let lastCheck = Date.now();
  window.setInterval(() => { const check = Date.now() - lastCheck >= 30000; if (check) lastCheck = Date.now(); void updates.tick(check); }, 1000);
  void updates.tick();
}
