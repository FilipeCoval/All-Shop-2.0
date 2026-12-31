import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const captures = await mkdtemp(join(tmpdir(), 'allshop-filamentos-'));
console.log(captures);
const server = await createServer({ server: { host: '127.0.0.1', port: 5193, strictPort: true }, plugins: [{
  name: 'catalog-test', enforce: 'pre',
  transform(_source, id) {
    if (id.endsWith('/hooks/useStoreCategories.ts')) return `export const useStoreCategories = () => ({categories: ['Impressão 3D','Cabos','Tv & Streaming','Áudio','Carregadores','Acessórios'].map(name => ({name}))});`;
  },
  configureServer(server) {
    server.middlewares.use('/__catalog', async (_req, response) => {
      response.setHeader('Content-Type', 'text/html');
      response.end(await server.transformIndexHtml('/__catalog', `<!doctype html><html lang="pt"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module">
        import React from 'react';
        import {createRoot} from 'react-dom/client';
        import ProductList from '/components/ProductList.tsx';
        import '/src/index.css';
        const noop = () => {};
        function Catalog() {
          const [category, change] = React.useState('Todas');
          const [term, search] = React.useState('');
          window.search = query => { change('Todas'); search(query); };
          return React.createElement(ProductList, {products: window.data, selectedCategory: category, onCategoryChange: next => { change(next); search(''); }, searchTerm: term, getStock: () => 2, onToggleWishlist: noop, onAddToCart: noop, onToggleCompare: noop, onOpenComparator: noop});
        }
        createRoot(document.getElementById('root')).render(React.createElement(Catalog));
      </script></body></html>`));
    });
  },
}] });
const base = { category: 'Impressão 3D', price: 12, image: '/brand/all-shop-icon-192.png', variants: [{name:'Preto', price:12}, {name:'Branco', price:12}] };
const products = [
  { ...base, id: 1, name: 'Filamento SUNLU PLA 1,75 mm — 1 kg', specs: { Marca: 'SUNLU', Material: 'PLA' } },
  { ...base, id: 2, name: 'Filamento ELEGOO PLA+ 1,75 mm — 1 kg', specs: { 'Marca / material': 'ELEGOO / PLA Plus (PLA+)' } },
];
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [390, 1280, 320, 768]) {
    const page = await browser.newPage({ viewport: { width, height: 960 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(data => { window.data = data; }, products);
    await page.goto('http://127.0.0.1:5193/__catalog', { waitUntil: 'domcontentloaded', timeout: 60000 });
    if (width === 390 || width === 768) await page.evaluate(() => document.documentElement.classList.add('dark'));
    const button = name => page.getByRole('button', { name, exact: true });
    const list = page.locator('h3');
    const brand = page.getByRole('combobox', { name: 'Marca' });
    await button('Impressão 3D').click();
    await brand.waitFor();
    await page.screenshot({ path: join(captures, `${width}.png`), animations: 'disabled' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(await brand.locator('option').allTextContents(), ['Todas as marcas', 'ELEGOO', 'SUNLU']);
    assert.equal(await list.count(), 2);
    await brand.selectOption('elegoo');
    assert.equal(await list.count(), 1);
    await button('PLA').click();
    assert.match(await list.innerText(), /SUNLU/);
    assert.equal(await brand.inputValue(), '');
    assert.equal(await brand.locator('option').count(), 2);
    await button('PLA+').click();
    assert.match(await list.innerText(), /ELEGOO/);
    await button('Cabos').click();
    assert.equal(await brand.count(), 0);
    await button('Impressão 3D').click();
    assert.equal(await list.count(), 2);
    await page.evaluate(() => {
      window.data = [...window.data,
        { ...window.data[0], name: 'Filamento Nova PLA', id: 3, specs: { Marca: 'Nova', Material: 'PLA' } },
        { ...window.data[0], name: 'Filamento ABC PETG', id: 4, specs: { Marca: 'ABC', Material: 'PETG' } },
        { ...window.data[0], name: 'Filamento privado ABS', isPrivate: true, id: 5, specs: { Marca: 'Oculta', Material: 'ABS' } },
      ];
      window.search('pla');
    });
    await button('Limpar pesquisa').waitFor();
    assert.equal(await list.count(), 3);
    await button('PLA').click();
    assert.equal(await list.count(), 2);
    await brand.selectOption('nova');
    assert.equal(await list.innerText(), 'Filamento Nova PLA');
    await page.evaluate(() => window.search('pteg'));
    await button('PETG').waitFor();
    assert.equal(await list.innerText(), 'Filamento ABC PETG');
    await button('Limpar pesquisa').click();
    assert.equal(await list.count(), 4);
    await button('Impressão 3D').click();
    assert.equal(await button('ABS').count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Catalog filters OK: ${width}px`);
  }
} finally {
  await browser.close();
  await server.close();
}
