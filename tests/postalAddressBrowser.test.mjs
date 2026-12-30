import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { pathToFileURL } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const server = await createServer({
  cacheDir: '.tools/vite-postal-address',
  server: { host: '127.0.0.1', port: 5187, strictPort: true },
  plugins: [{ name: 'postal-address-fixture', configureServer(server) {
    server.middlewares.use('/__postal-address-test', async (_req, res) => {
      res.setHeader('Content-Type', 'text/html');
      res.end(await server.transformIndexHtml('/__postal-address-test', '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/postalAddressPreview.tsx"></script></body></html>'));
    });
  } }],
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' }) });
  const postalUrl = 'https://json.geoapi.pt/codigo_postal/';
  const fixture = { CP: '4515-299', Localidade: 'Lomba', Concelho: 'Gondomar', 'Designação Postal': 'LOMBA GDM',
    partes: [{ 'Artéria': 'Rua Portal' }, { 'Artéria': 'Rua Portal de Baixo' }] };
  const leiria = { CP: '2400-135', Localidade: 'Leiria', Concelho: 'Leiria',
    partes: [{ 'Artéria': 'Travessa da Escola Técnica' }] };
  for (const [dark, width, pwa] of [[false, 390, false], [true, 390, false], [false, 1280, false], [false, 390, true]]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    if (pwa) await page.addInitScript(() => { const original = matchMedia.bind(window); window.matchMedia = q => q === '(display-mode: standalone)' ? { ...original(q), matches: true } : original(q); Object.defineProperty(navigator, 'standalone', { value: true }); });
    const requests = [];
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', async route => {
      const requestUrl = route.request().url();
      if (requestUrl.startsWith('http://127.0.0.1:5187')) return route.continue();
      if (!requestUrl.startsWith(postalUrl)) return route.abort();
      const cp = requestUrl.slice(postalUrl.length);
      requests.push(cp);
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (cp === '4515-299') return route.fulfill({ json: fixture, headers });
      if (cp === '2400-135') return route.fulfill({ json: leiria, headers });
      if (cp === '4514-299') return route.fulfill({ status: 404, json: { erro: 'Postal Code not found!' }, headers });
      return route.fulfill({ status: 429, json: {}, headers });
    });
    await page.goto('http://127.0.0.1:5187/__postal-address-test' + (dark ? '?dark' : ''), { waitUntil: 'domcontentloaded' });
    const zip = page.getByLabel('Código postal *', { exact: true });
    const city = page.getByLabel('Localidade *', { exact: true });
    const street = page.getByLabel('Rua *', { exact: true });
    await zip.fill('451529');
    await page.waitForTimeout(380);
    assert.deepEqual(requests, [], 'Incomplete postal code does not request the API');
    await zip.fill('4515299');
    await page.getByText('Código postal encontrado · Lomba · Gondomar', { exact: true }).waitFor();
    assert.equal(await zip.inputValue(), '4515-299');
    assert.equal(await city.inputValue(), 'Lomba');
    assert.deepEqual(requests, ['4515-299']);
    await street.fill('portal');
    await page.getByRole('button', { name: 'Rua Portal de Baixo', exact: true }).click();
    assert.equal(await street.inputValue(), 'Rua Portal de Baixo');
    await page.getByLabel('N.º de porta *', { exact: true }).fill('25');
    await city.fill('Porto');
    await page.getByText('A localidade indicada é diferente', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Utilizar Lomba', exact: true }).click();
    assert.equal(await city.inputValue(), 'Lomba');
    // A changed postal code can replace a locality previously auto-filled,
    // but does not silently overwrite the street or number.
    await zip.fill('2400135');
    await page.getByText('Código postal encontrado · Leiria', { exact: true }).waitFor();
    assert.equal(await city.inputValue(), 'Leiria');
    assert.equal(await street.inputValue(), 'Rua Portal de Baixo');
    await page.getByText('A rua não consta das sugestões', { exact: false }).waitFor();
    await zip.fill('4514299');
    await page.getByText('Código postal não encontrado.', { exact: false }).waitFor();
    assert.equal(await city.inputValue(), 'Leiria');
    await zip.fill('9999999');
    await page.getByText('Não foi possível consultar a morada.', { exact: false }).waitFor();
    await city.fill('Localidade manual');
    await street.fill('Rua manual');
    const address = JSON.parse(await page.getByTestId('address-value').innerText());
    assert.equal(address.city, 'Localidade manual');
    assert.equal(address.street, 'Rua manual');
    assert.equal(address.doorNumber, '25');
    await page.getByRole('button', {name:'Tentar novamente', exact:true}).click();
    await page.getByText('Não foi possível consultar a morada.', { exact: false }).waitFor();
    assert.equal(await city.inputValue(), 'Localidade manual');
    await zip.fill('4515299');
    await page.getByText('Código postal encontrado · Lomba · Gondomar', { exact: true }).waitFor();
    assert.equal(await city.inputValue(), 'Localidade manual', 'Manual locality survives lookup');
    // Change codes before the debounce completes: only the latest may apply.
    await zip.fill('2400135');
    await zip.fill('4515299');
    await page.waitForTimeout(500);
    assert.equal(await zip.inputValue(), '4515-299');
    assert.equal(await city.inputValue(), 'Localidade manual');
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close();
  }
  console.log('Postal checkout browser: light/dark/mobile, formatting, suggestions, manual edits and offline fallback OK');
} finally {
  await browser?.close();
  await server.close();
}
