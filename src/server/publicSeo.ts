import { STORE_ORIGIN, productPath, validProductId } from '../domain/storeRoutes.js';
import { effectiveProductPrice } from '../domain/productPricing.js';
import { publicProductSummary } from '../domain/productPresentation.js';
import { effectiveProductAvailability } from '../domain/productAvailability.js';
import type { Product } from '../../types.js';

const endpoint = 'https://firestore.googleapis.com/v1/projects/allshop-store-70851/databases/(default)/documents/products_public';
const logo = STORE_ORIGIN + '/brand/all-shop-share-1200x630.png';
export const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const safeJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

type FirestoreField = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean; timestampValue?: string; nullValue?: unknown; arrayValue?: { values?: FirestoreField[] }; mapValue?: { fields?: Record<string, FirestoreField> } };
type FirestoreDoc = { name: string; fields?: Record<string, FirestoreField>; updateTime?: string };
function parseField(field: FirestoreField): unknown {
  if ('stringValue' in field) return field.stringValue;
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return field.doubleValue;
  if ('booleanValue' in field) return field.booleanValue;
  if ('timestampValue' in field) return field.timestampValue;
  if (field.arrayValue) return (field.arrayValue.values ?? []).map(parseField);
  if (field.mapValue) return parseFields(field.mapValue.fields ?? {});
  return null;
}
function parseFields(fields: Record<string, FirestoreField>) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, parseField(value)]));
}
export function publicDocument(doc: FirestoreDoc): Product | null {
  const id = doc.name.split('/').pop();
  const data = parseFields(doc.fields ?? {});
  if (!validProductId(id) || data.isPrivate === true || typeof data.name !== 'string' || !data.name.trim() || (data.id != null && Number(data.id) !== Number(id))) return null;
  return { ...data, id: Number(id) } as unknown as Product;
}
async function request(url: string, fetcher: typeof fetch) {
  return fetcher(url, { signal: AbortSignal.timeout(8000) });
}
export async function fetchPublicProduct(id: string, fetcher = fetch): Promise<Product | null> {
  if (!validProductId(id)) return null;
  const response = await request(endpoint + '/' + id, fetcher);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Public catalog unavailable: ' + response.status);
  return publicDocument(await response.json() as FirestoreDoc);
}
export async function fetchPublicCatalog(fetcher = fetch) {
  const products = new Map<number, { product: Product; updatedTime?: string }>();
  const seen = new Set<string>();
  let token = '';
  do {
    const response = await request(endpoint + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : ''), fetcher);
    if (!response.ok) throw new Error('Public catalog unavailable: ' + response.status);
    const data = await response.json() as { documents?: FirestoreDoc[]; nextPageToken?: string };
    for (const doc of data.documents ?? []) {
      const product = publicDocument(doc);
      if (product) products.set(product.id, { product, updatedTime: doc.updateTime });
    }
    token = data.nextPageToken ?? '';
    if (token && seen.has(token)) throw new Error('Repeated catalog page token');
    if (token) seen.add(token);
  } while (token);
  return [...products.values()].sort((a, b) => a.product.id - b.product.id);
}

export const homeTitle = 'All-Shop | Eletrónica e Gadgets';
export const homeDescription = 'Loja online de eletrónica, filamentos para impressão 3D, TV Boxes e cabos em Portugal.';
export function productDescription(product: Product) {
  return (String(product.description ?? '').trim() || publicProductSummary(product) || product.name).replace(/\s+/g,' ').slice(0, 160);
}
export function productImage(product: Product) {
  try {
    const url = new URL(product.image, STORE_ORIGIN);
    return url.protocol === 'https:' ? url.href : logo;
  } catch { return logo; }
}
export function sitemapXml(entries: Awaited<ReturnType<typeof fetchPublicCatalog>>) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    '<url><loc>' + STORE_ORIGIN + '/</loc></url>\n' +
    entries.map(({product, updatedTime}) => '<url><loc>' + escapeHtml(STORE_ORIGIN + productPath(product.id)) + '</loc>' +
      (updatedTime && /^\d{4}-\d{2}-\d{2}T/.test(updatedTime) ? '<lastmod>' + escapeHtml(updatedTime) + '</lastmod>' : '') + '</url>').join('\n') + '\n</urlset>\n';
}
export function renderProductHtml(template: string, product: Product) {
  const title = product.name + ' | All-Shop';
  const description = productDescription(product);
  const canonical = STORE_ORIGIN + productPath(product.id);
  const image = productImage(product);
  const price = effectiveProductPrice(product);
  const variants = product.variants ?? [];
  const priceDisplay = (variants.length ? 'Desde ' : '') + new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(price);
  const availability = effectiveProductAvailability(product);
  const summary = String(product.description ?? '').trim() || publicProductSummary(product);
  const schema = { '@context': 'https://schema.org', '@type': 'Product', name: product.name, image, description: summary || product.name,
    url: canonical, ...(variants.length ? {} : { offers: { '@type': 'Offer', url: canonical, priceCurrency: 'EUR', price,
      availability: 'https://schema.org/' + (availability === 'AVAILABLE' ? 'InStock' : 'OutOfStock') } }) };
  const head = '<title>' + escapeHtml(title) + '</title><meta name="description" content="' + escapeHtml(description) + '"><link rel="canonical" href="' + canonical + '">' +
    Object.entries({'og:type':'product','og:site_name':'All-Shop','og:url':canonical,'og:title':title,'og:description':description,'og:image':image,'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description,'twitter:image':image})
      .map(([key,val]) => '<meta property="' + key + '" content="' + escapeHtml(val) + '">').join('') +
    '<script type="application/ld+json" id="server-product-schema">' + safeJson(schema) + '</script>';
  const content = '<main class="max-w-6xl mx-auto p-6"><a href="/">All-Shop</a><h1 class="text-2xl font-bold">' + escapeHtml(product.name) + '</h1><img class="max-w-xs" src="' + escapeHtml(image) + '" alt="' + escapeHtml(product.name) + '"><p>' + escapeHtml(priceDisplay) + '</p><p>' + escapeHtml(summary) + '</p>' +
    (variants.length ? '<ul>' + variants.map(v => '<li>' + escapeHtml(v.name) + '</li>').join('') + '</ul>' : '') +
    '<noscript>Ative JavaScript para escolher opções e utilizar o carrinho.</noscript></main>';
  return template.replace(/<!-- SEO & Metadata -->[\s\S]*?<!-- Mobile App Standalone Mode -->/, () => head + '\n<!-- Mobile App Standalone Mode -->')
    .replace(/<!-- Open Graph \/ Facebook \/ Telegram -->[\s\S]*?<!-- Favicon & App Icons -->/, '<!-- Favicon & App Icons -->')
    .replace(/<div id="root">[\s\S]*?<\/div>/, () => '<div id="root">' + content + '</div>');
}
