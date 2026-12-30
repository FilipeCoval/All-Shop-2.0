import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { storeNavigationPath, readStoreRoute } from '../src/domain/storeRoutes';
import { storeImage } from '../src/domain/storeImages';
import { renderCatalogHtml, renderProductHtml } from '../src/server/publicSeo';
import { catalogPage } from '../src/domain/catalogSeo';
import type { Product } from '../types';

const template = readFileSync('index.html', 'utf8');
const fixture = { id: 123, name: 'Filamento SUNLU PETG 1 kg', price: 11.5, stock: 2, category: 'Impressão 3D', image: '/brand/all-shop-logo.png', description: 'PETG', features: [] } as Product;
const pages = [template, renderProductHtml(template, fixture), renderCatalogHtml(template, catalogPage('/filamentos/petg')!, [fixture])];
for (const html of pages) {
  const match = html.match(/<script id="store-theme-bootstrap">([\s\S]*?)<\/script>/);
  assert.ok(match, 'bootstrap survives server template transformation');
  assert.ok(html.indexOf(match[0]) < html.indexOf('<body>'));
  for (const [saved, system, expected] of [['dark', false, true], ['light', true, false], [null, true, true], [null, false, false], ['blocked', true, true]] as const) {
    let dark = false, color = '', href = '';
    const documentElement = { dataset: { storeTheme: '' }, classList: { add() {}, toggle(name: string, value: boolean) { assert.equal(name, 'dark'); dark = value; } } };
    runInNewContext(match[1], {
      localStorage: { getItem() { if (saved === 'blocked') throw Error('Storage disabled'); return saved; } },
      window: { matchMedia: () => ({ matches: system }) },
      document: {
        documentElement,
        querySelector: () => ({ setAttribute(_name: string, value: string) { color = value; } }),
        createElement: () => ({ href: '', setAttribute() {} }),
        head: { appendChild(link: { href: string }) { href = link.href; } }
      }
    });
    assert.equal(dark, expected);
    assert.equal(documentElement.dataset.storeTheme, expected ? 'dark' : 'light');
    assert.equal(color, expected ? '#111827' : '#f97316');
    assert.equal(href, storeImage(expected ? '/brand/all-shop-logo-dark.png' : '/brand/all-shop-logo.png'));
  }
}
const origin = 'https://www.all-shop.net';
for (const [link, path, route] of [['/', '/', '#/'], ['/filamentos/petg', '/filamentos/petg', '#catalog/filamentos/petg'], ['/p/123', '/p/123', '#product/123']]) {
  assert.equal(storeNavigationPath(link, origin), path);
  assert.equal(readStoreRoute({ pathname: path, hash: '' }), route);
}
for (const url of ['/admin', '/missing', '/p/invalid', '/p/123?variant=Preto', '/?ref=friend', '/#allpoints', 'https://example.com/filamentos/petg', 'mailto:test@example.com']) {
  assert.equal(storeNavigationPath(url, origin), null);
}
console.log('First-paint theme: home, product and category, saved preference, system, blocked storage; logo and metadata. Canonical navigation guards: OK');
