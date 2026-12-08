import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 5181, strictPort: true }, plugins: [{ name: 'amendment-fixture', configureServer(server) { server.middlewares.use('/__amend-test', async (_req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(await server.transformIndexHtml('/__amend-test', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/orderAmendmentPreview.tsx"></script></body></html>')); }); } }] });
await server.listen();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const captures = await mkdtemp(join(tmpdir(), 'allshop-amendment-test-'));
try {
  for (const dark of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(60000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5181') ? route.continue() : route.abort());
    let writes = 0, requests = [];
    await page.route('**/api/update-order', route => {
      const body = route.request().postDataJSON(); requests.push(body);
      if (!body.preview) writes++;
      return route.fulfill({ json: { success: true, notificationSent: true, order: { total: 26 }, change: { additions: [{ name: 'Novo filamento', price: 14, quantity: 1 }], paidAmount: 12, due: 14, shippingCost: 0 } } });
    });
    await page.goto('http://127.0.0.1:5181/__amend-test' + (dark ? '?dark' : ''), { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.getByLabel('Escolher produto / versão').selectOption('2');
    await page.getByRole('button', { name: 'Acrescentar produto', exact: true }).click();
    assert.equal(writes, 0);
    await page.getByRole('button', { name: 'Rever alteração', exact: true }).click();
    await page.getByRole('heading', { name: 'Rever alteração' }).waitFor();
    assert.equal(writes, 0); assert.equal(requests.length, 1);
    await page.screenshot({ path: join(captures, dark ? 'dark.png' : 'light.png') });
    await page.getByRole('button', { name: 'Finalizar alteração e avisar a loja' }).click();
    await page.getByRole('status').waitFor();
    assert.equal(writes, 1); assert.equal(requests[1].expectedTotal, 26); assert.equal(requests[0].requestId, requests[1].requestId);
    await page.getByRole('button', { name: 'Concluído' }).click();
    assert.equal(await page.title(), 'Concluído'); assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close();
  }
  console.log('Mobile light/dark: review without writes, explicit finalization, same request ID, notification result and no overflow passed. Screenshots: ' + captures);
} finally { await browser.close(); await server.close(); }
