import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
// Reuse the isolated dashboard fixture. No production data or APIs are touched.
const server = await createServer({ server: { host: '127.0.0.1', port: 5184, strictPort: true }, plugins: [{
  name: 'topbar-isolated-fixture', enforce: 'pre',
  transform(source, id) {
    const path = id.replace(/\\/g, '/');
    if (path.endsWith('/src/features/admin/adminApi.ts')) return 'export const loadAdminSnapshot=()=>window.__supportTest.snapshot(); export const subscribeSupportTickets=(next)=>window.__supportTest.subscribe(next);';
    if (path.endsWith('/src/lib/firebase.ts')) return 'export const auth=null,firestore={},isFirebaseConfigured=true;';
    if (path.endsWith('/services/firebaseConfig.ts')) return 'export const auth=null,storage={},db={},dbDefault={},modularDb={},messaging=null; export const requestPushPermission=async()=>"test-token"; export const subscribeForegroundPush=()=>()=>{};';
    if (path.endsWith('/src/pwa/pwaClient.ts')) return `const state={online:true,needRefresh:true,offlineReady:false,installable:false,standalone:false,error:null}; export const getPwaClientState=()=>state; export const subscribePwaClient=()=>()=>{}; export const applyAllShopPwaUpdate=()=>{}; export const dismissOfflineReady=()=>{}; export const installAllShopPwa=()=>{};`;
    if (path.endsWith('/src/features/admin/adminMutations.ts')) return [...source.matchAll(/export (?:const|(?:async )?function) (\w+)/g)].map(m => m[1] === 'adminMutationsAvailable' ? 'export const adminMutationsAvailable=true;' : `export const ${m[1]}=(...args)=>window.__supportTest.call('${m[1]}',args);`).join('\n');
    if (path.endsWith('/src/features/admin/AdminActionEditor.tsx')) return source.replace("import { doc, onSnapshot } from 'firebase/firestore';", 'const doc=(_db,_collection,id)=>({id}); const onSnapshot=(ref,next)=>window.__supportTest.listen(ref,next);');
  },
  configureServer(server) { server.middlewares.use('/__topbar-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml('/__topbar-test', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/adminSupportPreview.tsx"></script></body></html>')); }); },
}] });
await server.listen();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const captures = await mkdtemp(join(tmpdir(), 'allshop-topbar-test-'));
try {
  for (const dark of [false, true]) for (const width of [320, 390, 620, 768, 1024, 1280, 1536, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    page.setDefaultTimeout(20000);
    const errors = []; page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
    await page.addInitScript(() => { Object.defineProperty(window, 'Notification', { value: { permission: 'granted' }, configurable: true }); });
    await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5184') ? route.continue() : route.abort());
    await page.goto(`http://127.0.0.1:5184/__topbar-test?tab=orders${dark ? '&dark' : ''}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('.admin-system-tools .push-active').waitFor();
    await page.getByRole('heading', { name: 'Encomendas', level: 1, exact: true }).waitFor();
    const layout = await page.locator('.admin-topbar').evaluate(header => {
      const rect = element => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
      const controls = [...header.querySelectorAll('.admin-search, .order-create-actions > button, .admin-system-tools > *')].map(e => ({ name: e.textContent.trim() || e.getAttribute('aria-label') || 'search', ...rect(e) }));
      const overlaps = controls.flatMap((a, i) => controls.slice(i + 1).filter(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1).map(b => `${a.name} / ${b.name}`));
      const heading = rect(header.querySelector('.admin-page-heading'));
      const bounds = rect(header);
      return { controls, overlaps, heading, bounds, viewport: innerWidth, overflow: document.documentElement.scrollWidth > innerWidth, clipped: [...header.querySelectorAll('button')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim()) };
    });
    assert.deepEqual(layout.overlaps, [], `Controls overlap at ${width}: ${JSON.stringify(layout)}`);
    assert.deepEqual(layout.clipped, [], `Button text clipped at ${width}`);
    assert.equal(layout.overflow, false, `Horizontal page overflow at ${width}`);
    for (const control of layout.controls) {
      assert.ok(control.left >= layout.bounds.left - 1 && control.right <= layout.bounds.right + 1, `Control outside header at ${width}: ${control.name}`);
      assert.ok(control.top >= layout.heading.bottom - 1 && control.bottom <= layout.bounds.bottom + 1, `Control outside header vertically at ${width}: ${control.name}`);
      assert.ok(control.height >= 43, `Control too small: ${control.name}`);
    }
    await page.screenshot({ path: join(captures, `${dark ? 'dark' : 'light'}-${width}.png`) });
    await page.getByRole('button', { name: 'Nova encomenda', exact: true }).click();
    await page.locator('.manual-order-editor').waitFor();
    assert.deepEqual(errors, [], `Browser errors at ${width}`);
    await page.close();
  }
  console.log('Admin topbar layout passed at 8 widths in both themes. Screenshots: ' + captures);
} finally { await browser.close(); await server.close(); }
