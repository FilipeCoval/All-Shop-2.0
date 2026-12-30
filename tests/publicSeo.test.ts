import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchPublicCatalog, fetchPublicProduct, publicDocument, renderProductHtml, renderCatalogHtml, sitemapXml } from '../src/server/publicSeo';
import { HOME_TITLE, productMetadata, productStructuredData, findSeoVariant, variantUrl } from '../src/domain/productSeo';
import { CATALOG_PAGES, catalogPage, catalogProducts, activeCatalogPages, productCatalogPages } from '../src/domain/catalogSeo';
import { readStoreRoute, normalizedStoreUrl } from '../src/domain/storeRoutes';
import og from '../api/og';
import sitemap from '../api/sitemap';

const doc = (id: string, privateProduct = false) => ({
  name: 'projects/x/databases/(default)/documents/products_public/' + id,
  updateTime: '2026-12-24T11:00:00Z',
  fields: {
    id: { integerValue: id },
    name: { stringValue: 'PLA <script>alert("x")</script> & 1kg' },
    description: { stringValue: 'Descrição & detalhes' },
    price: { doubleValue: 12.5 },
    stock: { integerValue: '4' },
    image: { stringValue: '/catalog/filaments/sunlu-pla.webp' },
    isPrivate: { booleanValue: privateProduct },
  },
});
const product = publicDocument(doc('123'))!;
assert.equal(publicDocument(doc('124', true)), null);
assert.equal(publicDocument(doc('abc')), null);
const resp = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const requests: string[] = [];
const fetcher: typeof fetch = async input => {
  const url = String(input); requests.push(url);
  if (url.includes('pageToken=next')) return resp({ documents: [doc('125'),doc('124',true)] });
  return resp({ documents: [doc('123')], nextPageToken: 'next' });
};
const entries = await fetchPublicCatalog(fetcher);
assert.equal(requests.length, 2);
assert.deepEqual(entries.map(x => x.product.id), [123,125]);
const xml = sitemapXml(entries);
assert.match(xml, /https:\/\/www\.all-shop\.net\/p\/123/);
assert.match(xml, /<lastmod>2026-12-24T11:00:00Z<\/lastmod>/);
assert.doesNotMatch(xml, /\/p\/124/);
await assert.rejects(() => fetchPublicCatalog(async () => resp({}, 503)));
assert.equal(await fetchPublicProduct('123', async () => resp({}, 404)), null);
await assert.rejects(() => fetchPublicProduct('123', async () => resp({}, 403)));
assert.equal(await fetchPublicProduct('124', async () => resp(doc('124',true))), null);

const loc = (pathname: string, hash = '', search = '') => ({ pathname, hash, search });
assert.equal(readStoreRoute(loc('/p/123')), '#product/123');
assert.equal(normalizedStoreUrl(loc('/', '#product/123?ref=friend', '?v=1')), '/p/123?v=1&ref=friend');
assert.equal(normalizedStoreUrl(loc('/', '#/product/123')), '/p/123');
assert.equal(normalizedStoreUrl(loc('/product/123')), '/p/123');
assert.equal(normalizedStoreUrl(loc('/p/123')), null);
assert.equal(normalizedStoreUrl(loc('/p/123', '#account?tab=orders')), '/#account?tab=orders');
assert.equal(normalizedStoreUrl(loc('/p/123', '#/')), '/#/');
assert.equal(readStoreRoute(loc('/missing')), '#not-found');
assert.equal(readStoreRoute(loc('/', '#allpoints')), '#allpoints');

const template = readFileSync('dist/index.html','utf8');
assert.match(template, /id="home-hero-preload"[^>]*fetchpriority="high"/);
const html = renderProductHtml(template, product);
assert.doesNotMatch(html, /id="home-hero-preload"/);
assert.match(html, /<h1[^>]*>PLA &lt;script&gt;/);
assert.match(html, /<link rel="canonical" href="https:\/\/www\.all-shop\.net\/p\/123">/);
assert.equal((html.match(/rel="canonical"/g) ?? []).length, 1);
assert.match(html, /src="\/assets\/loja-[^"]+\.js"/);
assert.match(html, /Descrição &amp; detalhes/);
assert.doesNotMatch(html, /<script>alert/);
assert.doesNotMatch(html, /location\.replace/);
assert.match(html, /"price":12.5/);
assert.doesNotMatch(html, /<h1>All-Shop<\/h1>/);
const variantProduct = {
  ...product, name: 'Filamento SUNLU PLA 1 kg', variantLabel: 'Cor', specs: { Marca: 'SUNLU' },
  variants: [
    { name: 'Preto', price: 11.5, stock: 0, image: '/black.webp' },
    { name: 'Azul & Branco', price: 12.5, stock: 2, description: 'Cor Azul & Branco', image: '/blue.webp' }
  ]
};
const variantSchema = productStructuredData(variantProduct) as any;
assert.equal(variantSchema['@type'], 'ProductGroup');
assert.equal(variantSchema.productGroupID, '123');
assert.deepEqual(variantSchema.variesBy, ['https://schema.org/color']);
assert.equal(variantSchema.brand.name, 'SUNLU');
assert.equal(variantSchema.hasVariant[0].offers.availability, 'https://schema.org/OutOfStock');
assert.equal(variantSchema.hasVariant[1].offers.availability, 'https://schema.org/InStock');
assert.equal(variantSchema.hasVariant[1].offers.price, 12.5);
assert.equal(variantSchema.hasVariant[1].color, 'Azul & Branco');
assert.equal(variantSchema.hasVariant[1].url, 'https://www.all-shop.net/p/123?variant=Azul+%26+Branco');
assert.equal(variantSchema.hasVariant[1].image, 'https://www.all-shop.net/blue.webp');
assert.notEqual(variantSchema.hasVariant[0].sku, variantSchema.hasVariant[1].sku);
assert.equal(variantSchema.aggregateRating, undefined);
assert.equal((productStructuredData(variantProduct, [{rating: 4},{rating: 5},{rating: 8}]) as any).aggregateRating.ratingValue, 4.5);
assert.equal((productStructuredData({...variantProduct, availabilityMode: 'COMING_SOON'}) as any).hasVariant[1].offers.availability, 'https://schema.org/OutOfStock');
assert.equal((productStructuredData({...product, price: 0}) as any).offers, undefined);
assert.equal((productStructuredData({...product, price: 8, originalPrice: 12, promoEndsAt: '2020-01-01'}) as any).offers.price, 12);
assert.equal(findSeoVariant(variantProduct, 'invalid'), undefined);
assert.equal(findSeoVariant(variantProduct, 'Azul & Branco')?.price, 12.5);
assert.equal(productMetadata(variantProduct, variantProduct.variants[1]).canonical, 'https://www.all-shop.net/p/123');
assert.equal(variantUrl(variantProduct,'Azul & Branco'), variantSchema.hasVariant[1].url);
const variantHtml = renderProductHtml(template, variantProduct, 'Azul & Branco');
assert.match(variantHtml, /<title>Filamento SUNLU PLA 1 kg — Azul &amp; Branco \| All-Shop<\/title>/);
assert.match(variantHtml, /href="https:\/\/www\.all-shop\.net\/p\/123\?variant=Azul\+%26\+Branco"/);
assert.match(variantHtml, /"@type":"ProductGroup"/);
assert.match(variantHtml, /Azul &amp; Branco — Disponível/);
assert.match(variantHtml, /meta name="twitter:title"/);
assert.ok(template.includes(HOME_TITLE));
assert.match(template, /"@type":"Organization"/);
assert.equal(normalizedStoreUrl(loc('/p/123', '#product/124', '?variant=Preto&ref=abc')), '/p/124?ref=abc');
assert.equal(normalizedStoreUrl(loc('/p/123', '#/', '?variant=Preto')), '/#/');
const pla = {...variantProduct, category:'Impressão 3D', name:'Filamento SUNLU PLA 1 kg', specs:{Marca:'SUNLU',Material:'PLA'}};
const plus = {...pla,id:124,name:'Filamento ELEGOO PLA+ 1 kg',specs:{Marca:'ELEGOO',Material:'PLA+'}};
const petg = {...pla,id:125,name:'Filamento SUNLU PETG 1 kg',specs:{Marca:'SUNLU',Material:'PETG'}};
const silk = {...pla,id:126,name:'Filamento SUNLU PLA Silk Multicolor',specs:{Marca:'SUNLU',Material:'PLA',Acabamento:'Silk'}};
const tv = {...product,id:127,name:'TV Box H96 Max',category:'Tv & Streaming'};
const hidden = {...plus,id:128,isPrivate:true};
const accessory = {...pla,id:129,name:'Secador para filamentos PLA',category:'Impressão 3D'};
const catalog = [pla,plus,petg,silk,tv,hidden,accessory];
assert.equal(CATALOG_PAGES.length,11);
assert.deepEqual(catalogProducts(catalog,catalogPage('/filamentos/pla')!).map(p=>p.id),[123,126]);
assert.deepEqual(catalogProducts(catalog,catalogPage('/filamentos/pla-plus')!).map(p=>p.id),[124]);
assert.deepEqual(catalogProducts(catalog,catalogPage('/filamentos/petg')!).map(p=>p.id),[125]);
assert.deepEqual(catalogProducts(catalog,catalogPage('/filamentos/multicolor')!).map(p=>p.id),[126]);
assert.deepEqual(catalogProducts(catalog,catalogPage('/marcas/sunlu')!).map(p=>p.id),[123,125,126]);
assert.deepEqual(catalogProducts(catalog,catalogPage('/tv-boxes')!).map(p=>p.id),[127]);
assert.ok(!activeCatalogPages(catalog).some(p=>p.path==='/marcas/eryone'));
assert.equal(catalogPage('/filamentos/inexistente'),undefined);
assert.equal(readStoreRoute(loc('/filamentos/petg')),'#catalog/filamentos/petg');
assert.equal(normalizedStoreUrl(loc('/filamentos/petg','#/')),'/#/');
assert.equal(normalizedStoreUrl(loc('/marcas/sunlu','#product/123')),'/p/123');
assert.ok(productCatalogPages(pla).some(p=>p.path==='/marcas/sunlu'));
const catHtml=renderCatalogHtml(template,catalogPage('/filamentos/petg')!,catalog);
assert.doesNotMatch(catHtml, /id="home-hero-preload"/);
assert.match(catHtml,/<h1[^>]*>Filamentos PETG<\/h1>/);
assert.match(catHtml,/href="\/p\/125"/);
assert.match(catHtml,/<img[^>]+alt="Filamento SUNLU PETG 1 kg"/);
assert.match(catHtml,/id="initial-public-catalog"/);
const initialCatalog = JSON.parse(catHtml.match(/<script type="application\/json" id="initial-public-catalog">([\s\S]*?)<\/script>/)![1]);
assert.ok(initialCatalog.some((p: any)=>p.id===123), 'Bootstrap must include the complete public catalog for subsequent navigation');
assert.ok(!initialCatalog.some((p: any)=>p.id===128), 'Private products must never enter initial data');
assert.doesNotMatch(catHtml,/href="\/p\/123"/);
assert.match(catHtml,/"@type":"CollectionPage"/);
assert.match(catHtml,/rel="canonical" href="https:\/\/www\.all-shop\.net\/filamentos\/petg"/);
assert.match(renderCatalogHtml(template,catalogPage('/marcas/eryone')!,catalog),/noindex,follow/);
const categoryXml=sitemapXml(catalog.filter(p=>!p.isPrivate).map(product=>({product})));
assert.match(categoryXml,/\/filamentos\/petg<\/loc>/);
assert.doesNotMatch(categoryXml,/\/marcas\/eryone<\/loc>/);
assert.equal((productStructuredData(pla) as any).hasVariant[0].offers.shippingDetails.shippingRate.value,4.99);
assert.equal((productStructuredData({...product,ean:'4006381333931'} as any) as any).gtin,'4006381333931');
assert.equal((productStructuredData({...product,ean:'1234567890123'} as any) as any).gtin,undefined);
const config = JSON.parse(readFileSync('vercel.json','utf8'));
assert.ok(config.rewrites.some((r: any) => r.source === '/sitemap.xml' && r.destination === '/api/sitemap'));
assert.ok(!config.rewrites.some((r: any) => r.source === '/(.*)'));
assert.match(readFileSync('dist/robots.txt','utf8'), /Sitemap: https:\/\/www\.all-shop\.net\/sitemap\.xml/);

function mockResponse() {
  const result = { statusCode: 0, body: '', headers: {} as Record<string,string>, redirectTo: '' };
  const res = {
    setHeader: (k: string, v: string) => { result.headers[k] = v; return res; },
    status: (code: number) => { result.statusCode = code; return res; },
    send: (body: string) => { result.body = body; return res; },
    redirect: (code: number, url: string) => { result.statusCode = code; result.redirectTo = url; return res; },
  };
  return { res: res as any, result };
}
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async () => resp(doc('123'));
  let {res,result} = mockResponse();
  await og({query:{canonical:'1',id:'123'}} as any,res);
  assert.equal(result.statusCode,200); assert.match(result.body, /<h1[^>]*>PLA/);
  ({res,result} = mockResponse());
  await og({query:{legacy:'1',id:'123',ref:'abc'}} as any,res);
  assert.equal(result.statusCode,308); assert.equal(result.redirectTo,'/p/123?ref=abc');
  ({res,result} = mockResponse());
  await og({query:{id:'123'}} as any,res);
  assert.equal(result.statusCode,200);
  assert.doesNotMatch(result.body, /4\.9\/5|OFERTA RELÂMPAGO|Entrega 24h/);
  assert.match(result.body, /Descrição &amp; detalhes/);
  globalThis.fetch = async () => resp({documents:[doc('123')]});
  ({res,result}=mockResponse());
  await og({query:{collection:'marcas/eryone'}} as any,res);
  assert.equal(result.statusCode,200); assert.equal(result.headers['X-Robots-Tag'],'noindex, follow');
  ({res,result}=mockResponse());
  await og({query:{collection:'filamentos/unknown'}} as any,res);
  assert.equal(result.statusCode,404);
  globalThis.fetch = async () => resp({},404);
  ({res,result}=mockResponse());
  await og({query:{canonical:'1',id:'123'}} as any,res);
  assert.equal(result.statusCode,404);
  globalThis.fetch = async () => resp({},503);
  ({res,result}=mockResponse());
  await og({query:{canonical:'1',id:'123'}} as any,res);
  assert.equal(result.statusCode,503);
  ({res,result}=mockResponse());
  await sitemap({} as any,res);
  assert.equal(result.statusCode,503);
} finally { globalThis.fetch = originalFetch; }
console.log('Public SEO regressions: OK');

const islandSchema = productStructuredData(variantProduct, [], 'pt_ilhas') as any;
assert.equal(islandSchema.hasVariant[1].offers.availability, 'https://schema.org/OutOfStock');
assert.equal(islandSchema.hasVariant[1].offers.price, 12.5);
assert.equal(islandSchema.hasVariant[1].offers.shippingDetails, undefined);
assert.match(islandSchema.hasVariant[1].offers.url,/region_id=pt_ilhas/);
const islandHtml = renderProductHtml(template, variantProduct, 'Azul & Branco', 'pt_ilhas');
assert.match(islandHtml,/Indisponível nesta região/);
assert.match(islandHtml,/não enviamos para os Açores e Madeira/);
assert.doesNotMatch(islandHtml,/"availability":"https:\/\/schema.org\/InStock"/);
assert.equal((productStructuredData(variantProduct, [], 'pt_continental') as any).hasVariant[1].offers.availability,'https://schema.org/InStock');
