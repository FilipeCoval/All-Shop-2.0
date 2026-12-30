import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { build, preview } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
// Isolated production bundle of the actual checkout. No Firebase writes or
// real orders: the same fixture used by the checkout browser tests records calls.
await build({
  configFile: false, logLevel: 'error',
  plugins: [react(), tailwindcss(), {
    name: 'isolated-checkout-pwa',
    transformIndexHtml: { order: 'pre', handler: () => '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/directCheckoutPreview.tsx"></script></body></html>' },
  }, VitePWA({ registerType: 'prompt', injectRegister: false, manifest: false,
    strategies: 'injectManifest', srcDir: 'src/pwa', filename: 'sw.ts',
    injectManifest: { rollupFormat: 'iife' },
  })],
  build: { outDir: '.tools/postal-pwa-dist', emptyOutDir: true },
});
const server = await preview({ configFile: false, build: { outDir: '.tools/postal-pwa-dist' }, preview: { host: '127.0.0.1', port: 5188, strictPort: true } });
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' });
  await context.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5188') ? route.continue() : route.abort());
  const page = await context.newPage();
  await page.addInitScript(() => { const original = matchMedia.bind(window); window.matchMedia = q => q === '(display-mode: standalone)' ? { ...original(q), matches: true } : original(q); });
  await page.goto('http://127.0.0.1:5188/');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
  await page.reload();
  assert.ok(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)), 'Actual store worker controls the built checkout');
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Continuar Compra' }).click();
  await page.getByLabel('Código postal *', { exact: true }).fill('2400135');
  await page.getByText('Não foi possível consultar a morada.', { exact: false }).waitFor();
  await page.getByLabel('Localidade *', { exact: true }).fill('Leiria');
  await page.getByLabel('Rua *', { exact: true }).fill('Rua manual');
  assert.equal(await page.getByLabel('Localidade *', { exact: true }).inputValue(), 'Leiria');
  assert.equal((await page.evaluate(() => window.checkoutCalls)).length, 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: '.tools/checkout-address-pwa-offline.png', fullPage: true });
  await context.close();
  console.log('Built mobile PWA: actual service worker, offline reload and manual address fallback passed; no orders created.');
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
