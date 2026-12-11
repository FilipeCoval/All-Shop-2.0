import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 5183, strictPort: true }, plugins: [{
  name: 'support-isolated-fixture', enforce: 'pre',
  transform(source, id) {
    const path = id.replace(/\\/g, '/');
    if (path.endsWith('/src/features/admin/adminApi.ts')) return 'export const loadAdminSnapshot=()=>window.__supportTest.snapshot(); export const subscribeSupportTickets=(next)=>window.__supportTest.subscribe(next);';
    if (path.endsWith('/src/lib/firebase.ts')) return 'export const auth=null,firestore={},isFirebaseConfigured=true;';
    if (path.endsWith('/src/features/admin/adminMutations.ts')) return [...source.matchAll(/export (?:const|(?:async )?function) (\w+)/g)].map(m => m[1] === 'adminMutationsAvailable' ? 'export const adminMutationsAvailable=true;' : `export const ${m[1]}=(...args)=>window.__supportTest.call('${m[1]}',args);`).join('\n');
    if (path.endsWith('/src/features/admin/AdminActionEditor.tsx')) return source.replace("import { doc, onSnapshot } from 'firebase/firestore';", 'const doc=(_db,_collection,id)=>({id}); const onSnapshot=(ref,next)=>window.__supportTest.listen(ref,next);');
  },
  configureServer(server) { server.middlewares.use('/__support-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml('/__support-test', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/adminSupportPreview.tsx"></script></body></html>')); }); },
}] });
await server.listen();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const captures = await mkdtemp(join(tmpdir(), 'allshop-support-test-'));
try {
  for (const [dark, width] of [[false, 1440], [true, 390], [true, 1440], [false, 390]]) {
    const page = await browser.newPage({ viewport: { width, height: width < 600 ? 740 : 900 } });
    page.setDefaultTimeout(20000);
    const errors = []; page.on('pageerror', e => { errors.push(e.message); console.log('Page error: ' + e.message); });
    await page.addInitScript(() => {
      // Reproduce browsers where scrolling returns a Promise, not void.
      for (const method of ['scrollIntoView', 'scrollTo']) {
        const native = Element.prototype[method];
        Element.prototype[method] = function(...args) { native.apply(this, args); return Promise.resolve(); };
      }
    });
    await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5183') ? route.continue() : route.abort());
    await page.goto(`http://127.0.0.1:5183/__support-test?tab=support${dark ? '&dark' : ''}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.getByRole('button', { name: 'Gerir', exact: true }).first().click();
    const drawer = page.locator('.support-editor');
    await drawer.waitFor();
    await page.evaluate(() => { window.__supportTest.failNext = true; });
    await drawer.getByRole('button', { name: 'Guardar estado', exact: true }).click();
    await drawer.getByRole('alert').filter({ hasText: 'Falha de teste ao guardar.' }).waitFor();
    assert.equal(await drawer.getByRole('button', { name: 'Fechar', exact: true }).isEnabled(), true, 'An API error must not freeze the window');
    await page.evaluate(() => { window.__supportTest.delay = 250; });
    await drawer.getByLabel('Estado do pedido', { exact: true }).selectOption('Resolvido');
    await drawer.getByRole('button', { name: 'Guardar estado', exact: true }).click();
    assert.equal(await drawer.getByRole('button', { name: 'Fechar', exact: true }).isDisabled(), true, 'Keep pending save safe');
    await page.getByText('Pedido marcado como resolvido. Pode fechar a conversa.', { exact: true }).waitFor();
    await page.screenshot({ path: join(captures, `${dark ? 'dark' : 'light'}-${width}.png`) });
    await drawer.getByRole('button', { name: 'Fechar', exact: true }).click();
    await drawer.waitFor({ state: 'detached' });
    await page.getByRole('heading', { name: 'Suporte', exact: true, level: 1 }).waitFor();
    const scrollPosition = await page.evaluate(() => scrollY);
    assert.equal(scrollPosition, 0, 'Conversation scrolling must not move the dashboard');
    assert.equal(await page.evaluate(() => window.__supportTest.listenerCount()), 0, 'Ticket listener disposed on close');
    assert.ok(await page.locator('tbody tr').filter({ hasText: 'Resolvido' }).count());
    await page.getByRole('button', { name: 'Gerir', exact: true }).first().click();
    assert.equal(await drawer.getByLabel('Estado do pedido', { exact: true }).inputValue(), 'Resolvido');
    await drawer.getByLabel('Resposta ao cliente').fill('Troca combinada. Obrigado!');
    await drawer.getByRole('button', { name: 'Enviar mensagem', exact: true }).click();
    await page.getByText('Mensagem enviada ao cliente.', { exact: true }).waitFor();
    if (width > 600) await page.getByRole('button', { name: 'Fechar conversa', exact: true }).click({ position: { x: 5, y: 5 } });
    else await drawer.getByRole('button', { name: 'Fechar', exact: true }).click();
    await drawer.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Gerir', exact: true }).nth(1).click();
    await drawer.getByRole('button', { name: 'Fechar', exact: true }).click();
    assert.deepEqual(errors, [], 'Resolve and close must not crash or trigger React cleanup errors');
    assert.ok(await page.locator('.admin-shell').isVisible());
    assert.equal(await page.evaluate(() => window.__supportTest.listenerCount()), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close();
  }
  console.log('Support dashboard lifecycle passed. Screenshots: ' + captures);
} finally { await browser.close(); await server.close(); }
