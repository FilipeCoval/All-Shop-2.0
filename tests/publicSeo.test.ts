import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fetchPublicCatalog, fetchPublicProduct, publicDocument, renderProductHtml, sitemapXml } from '../src/server/publicSeo';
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
const html = renderProductHtml(template, product);
assert.match(html, /<h1[^>]*>PLA &lt;script&gt;/);
assert.match(html, /<link rel="canonical" href="https:\/\/www\.all-shop\.net\/p\/123">/);
assert.equal((html.match(/rel="canonical"/g) ?? []).length, 1);
assert.match(html, /src="\/assets\/loja-[^"]+\.js"/);
assert.match(html, /Descrição &amp; detalhes/);
assert.doesNotMatch(html, /<script>alert/);
assert.doesNotMatch(html, /location\.replace/);
assert.match(html, /"price":12.5/);
assert.doesNotMatch(html, /<h1>All-Shop<\/h1>/);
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
