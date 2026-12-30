import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 5193, strictPort: true }, plugins: [{
  name: 'izigo-panel-fixture', enforce: 'pre',
  transform(source, id) {
    if (id.replaceAll('\\', '/').endsWith('/src/features/admin/adminMutations.ts')) return `export const adminMutationsAvailable=true; export async function izigoOperation(id,action,data){window.calls.push({action,data}); if(action==='load')return {mode:'test',job:window.job}; if(action==='create'){window.job={payload:{referencia:'test123',peso_kg:data.weight,volumes:data.volumes,transportadora:data.carrier}}; if(window.failOnce){window.failOnce=false;throw new Error('Falha simulada: repita o pedido guardado.');} window.job.shipment={id:'demo',estado:'pendente',transportadora:data.carrier,numero_envio:'DEMO-TEST'};} if(action==='cancel')window.job.shipment.estado='anulado'; return {mode:'test',job:structuredClone(window.job)};}`;
  },
  configureServer(server) { server.middlewares.use('/__izigo-test', async (_req, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(await server.transformIndexHtml('/__izigo-test', `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><main class="admin-detail-body" style="padding:16px;max-width:560px"><div id="root"></div></main><script type="module" src="/tests/izigoPreview.tsx"></script></body></html>`));
  }); },
}] });
await server.listen();
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
await mkdir('.tools', { recursive: true });
try {
  for (const width of [540, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = []; page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', (dialog) => dialog.accept());
    await page.route('**/*', (route) => route.request().url().startsWith('http://127.0.0.1:5193') ? route.continue() : route.abort());
    await page.goto('http://127.0.0.1:5193/__izigo-test');
    await page.getByRole('button', { name: 'Criar envio IziGO', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'Falha simulada' }).waitFor();
    await page.getByRole('button', { name: 'Repetir pedido guardado', exact: true }).click();
    await page.getByText('CTT · DEMO-TEST · pendente', { exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Abrir etiqueta oficial' }).isEnabled(), true);
    assert.equal(await page.evaluate(() => calls.filter((item) => item.action === 'create').length), 2);
    assert.ok(await page.getByText('O rastreio de demonstração', { exact: false }).isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Panel must fit mobile viewport');
    await page.screenshot({ path: `.tools/izigo-panel-${width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Anular envio IziGO', exact: true }).click();
    await page.getByText('CTT · DEMO-TEST · anulado', { exact: true }).waitFor();
    assert.deepEqual(errors, []); await page.close();
  }
  console.log('IziGO panel retry, cancellation and mobile layout passed.');
} finally { await browser.close(); await server.close(); }

