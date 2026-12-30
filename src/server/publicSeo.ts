import { variantLabel } from '../domain/variantLabel.js';
import { withFilamentImageCutout } from '../domain/filamentImageOverrides.js';
import { storeImage, storeImageSet } from '../domain/storeImages.js';
import { STORE_ORIGIN, productPath, validProductId } from '../domain/storeRoutes.js';
import { activeCatalogPages, catalogProducts, productCatalogPages, type CatalogPage } from '../domain/catalogSeo.js';
import { SHARE_IMAGE } from '../domain/productSeo.js';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_COST, isExcludedMerchantRegion, MAINLAND_ONLY_MESSAGE, MERCHANT_ISLAND_REGION } from '../domain/shipping.js';
import { effectiveProductPrice } from '../domain/productPricing.js';
import { productDescription, productMetadata, productStructuredData, findSeoVariant, variantUrl } from '../domain/productSeo.js';
import { effectiveProductAvailability } from '../domain/productAvailability.js';
import { INITIAL_PUBLIC_CATALOG_ID } from '../domain/initialPublicCatalog.js';
import { publicProductSummary } from '../domain/productPresentation.js';
import type { Product } from '../../types.js';

const endpoint = 'https://firestore.googleapis.com/v1/projects/allshop-store-70851/databases/(default)/documents/products_public';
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

export function sitemapXml(entries: Awaited<ReturnType<typeof fetchPublicCatalog>>) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    '<url><loc>' + STORE_ORIGIN + '/</loc></url>\n' +
    activeCatalogPages(entries.map(e=>e.product)).map(page=>'<url><loc>' + STORE_ORIGIN + page.path + '</loc></url>\n').join('') +
    entries.map(({product, updatedTime}) => '<url><loc>' + escapeHtml(STORE_ORIGIN + productPath(product.id)) + '</loc>' +
      (updatedTime && /^\d{4}-\d{2}-\d{2}T/.test(updatedTime) ? '<lastmod>' + escapeHtml(updatedTime) + '</lastmod>' : '') + '</url>').join('\n') + '\n</urlset>\n';
}
export function renderProductHtml(template: string, product: Product, variantName?: string, region?: string) {
  product = withFilamentImageCutout(product);
  const selected = findSeoVariant(product, variantName);
  const { title, description, canonical, image } = productMetadata(product, selected);
  const variants = product.variants ?? [];
  const price = selected?.price ?? effectiveProductPrice(product);
  const currency = (amount: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(amount);
  const priceDisplay = (variants.length && !selected ? 'Desde ' : '') + currency(price);
  const excluded = isExcludedMerchantRegion(region);
  const availability = (stock: unknown) => excluded ? 'Indisponível nesta região' : ({ AVAILABLE: 'Disponível', COMING_SOON: 'Brevemente disponível', OUT_OF_STOCK: 'Indisponível' })[effectiveProductAvailability(product, stock)];
  const summary = productDescription(product, selected);
  const schema = productStructuredData(product, [], region);
  const head = '<title>' + escapeHtml(title) + '</title><meta name="description" content="' + escapeHtml(description) + '"><link rel="canonical" href="' + canonical + '">' +
    Object.entries({'og:type':'product','og:site_name':'All-Shop','og:url':canonical,'og:title':title,'og:description':description,'og:image':image,'og:image:secure_url':image,'og:image:alt':product.name,'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description,'twitter:image':image})
      .map(([key,val]) => '<meta ' + (key.startsWith('twitter:') ? 'name' : 'property') + '="' + key + '" content="' + escapeHtml(val) + '">').join('') +
    '<script type="application/ld+json" id="server-product-schema">' + safeJson(schema) + '</script>';
  const renderImage = storeImage(image, true);
  const imageSet = storeImageSet(image);
  const content = '<main class="max-w-6xl mx-auto p-6"><a href="/">All-Shop</a><h1 class="text-2xl font-bold">' + escapeHtml(product.name) + '</h1><img class="max-w-xs" src="' + escapeHtml(renderImage) + '" fetchpriority="high" decoding="async"' + (imageSet ? ' srcset="' + escapeHtml(imageSet) + '" sizes="(max-width: 640px) 90vw, 600px"' : '') + ' alt="' + escapeHtml(product.name) + '"><p>' + escapeHtml(priceDisplay) + '</p><p>' + escapeHtml(summary) + '</p>' +
    (selected ? '<p>' + escapeHtml(selected.name + ' — ' + availability(selected.stock ?? 0)) + '</p>' : !variants.length ? '<p>' + escapeHtml(availability(product.stock)) + '</p>' : '') +
    (variants.length ? '<ul>' + variants.map(v => '<li><a href="' + escapeHtml(variantUrl(product, v.name)+(excluded?'&region_id='+MERCHANT_ISLAND_REGION:'')) + '">' + escapeHtml(variantLabel(v)) + '</a> — ' + escapeHtml(currency(v.price)) + ' — ' + escapeHtml(availability(v.stock ?? 0)) + '</li>').join('') + '</ul>' : '') +
    '<p>' + escapeHtml(MAINLAND_ONLY_MESSAGE) + '</p>' + (excluded ? '<p>Produto indisponível para entrega na região selecionada.</p>' : '<p>Envio normal: ' + escapeHtml(currency(STANDARD_SHIPPING_COST)) + '; portes grátis para clientes registados a partir de ' + escapeHtml(currency(FREE_SHIPPING_THRESHOLD)) + '. Preparação: 1–3 dias úteis; transporte: 1–3 dias úteis.</p>') + '<p><a href="/#terms">Condições de envio</a> · <a href="/#returns">Trocas e devoluções</a>.</p><nav aria-label="Categorias relacionadas">' + productCatalogPages(product).map(page=>'<a href="'+page.path+'">'+escapeHtml(page.heading)+'</a> ').join('') + '</nav><noscript>Ative JavaScript para escolher opções e utilizar o carrinho.</noscript></main>';
  return template.replace(/<!-- SEO & Metadata -->[\s\S]*?<!-- Mobile App Standalone Mode -->/, () => head + '\n<!-- Mobile App Standalone Mode -->')
    .replace(/<!-- Open Graph \/ Facebook \/ Telegram -->[\s\S]*?<!-- Favicon & App Icons -->/, '<!-- Favicon & App Icons -->')
    .replace(/<div id="root">[\s\S]*?<\/div>/, () => '<div id="root">' + content + '</div>');
}

export function renderCatalogHtml(template: string, page: CatalogPage, products: Product[]) {
  const relevant = catalogProducts(products, page);
  const related = activeCatalogPages(products).filter(p=>p.path!==page.path);
  const canonical = STORE_ORIGIN + page.path;
  const title = page.heading + ' | All-Shop';
  const schema = { '@context': 'https://schema.org', '@type': 'CollectionPage', name: page.heading, description: page.description, url: canonical,
    mainEntity: { '@type': 'ItemList', itemListElement: relevant.map((p,i)=>({'@type':'ListItem',position:i+1,url: STORE_ORIGIN + productPath(p.id),name:p.name})) } };
  const head = '<title>'+escapeHtml(title)+'</title><meta name="description" content="'+escapeHtml(page.description)+'"><link rel="canonical" href="'+canonical+'">'+
    (!relevant.length ? '<meta name="robots" content="noindex,follow">' : '') +
    Object.entries({'og:type':'website','og:site_name':'All-Shop','og:url':canonical,'og:title':title,'og:description':page.description,'og:image':SHARE_IMAGE,'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':page.description,'twitter:image':SHARE_IMAGE}).map(([key,val])=>'<meta '+(key.startsWith('twitter:')?'name':'property')+'="'+key+'" content="'+escapeHtml(val)+'">').join('')+
    '<script type="application/ld+json" id="server-category-schema">'+safeJson(schema)+'</script>';
  const currency = (amount: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(amount);
  const content = '<main data-server-catalog="'+escapeHtml(page.path)+'">'+
    '<section class="container mx-auto max-w-6xl px-4 py-8"><a href="/" class="text-sm font-semibold text-primary hover:underline">Voltar à loja</a><h1 class="mt-4 text-3xl font-black text-gray-900 dark:text-white">'+escapeHtml(page.heading)+'</h1><p class="mt-3 max-w-3xl text-gray-600 dark:text-slate-300">'+escapeHtml(page.intro)+'</p></section>'+
    (relevant.length ? '<section class="scroll-mt-20 pt-2 pb-12 bg-gray-50 dark:bg-[#020617] min-h-[600px]"><div class="container mx-auto px-4"><div class="max-w-6xl mx-auto mb-8 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-[#0f172a] p-4 shadow-sm"><a href="/" class="text-sm font-bold text-primary hover:underline">Ver catálogo completo</a></div><div class="max-w-6xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">'+relevant.slice(0,9).map((original,index)=>{
      const p = withFilamentImageCutout(original);
      const stock = Number.isFinite(Number(p.stock)) ? Math.max(0,Number(p.stock)) : (p.variants ?? []).reduce((sum,v)=>sum+Math.max(0,Number(v.stock)||0),0);
      const availability = effectiveProductAvailability(p, stock);
      const label = { AVAILABLE:'Disponível', COMING_SOON:'Em breve', OUT_OF_STOCK:'Esgotado' }[availability];
      return '<article class="relative w-full h-[480px] lg:h-[450px] bg-white dark:bg-[#0f172a] rounded-[2.5rem] overflow-hidden shadow-sm border border-gray-100 dark:border-slate-800 flex flex-col"><a href="'+productPath(p.id)+'" class="relative h-56 lg:h-64 flex items-center justify-center p-6 lg:p-8"><img src="'+escapeHtml(storeImage(p.image || SHARE_IMAGE))+'" loading="'+(index<3?'eager':'lazy')+'" decoding="async" alt="'+escapeHtml(p.name)+'" class="max-w-full max-h-full object-contain"></a><div class="px-6 lg:px-8 pb-6 lg:pb-8 flex flex-col flex-1"><span class="text-[10px] font-black text-primary uppercase tracking-[0.2em] mb-1">'+escapeHtml(p.category)+'</span><a href="'+productPath(p.id)+'"><h2 class="text-xl font-black text-gray-900 dark:text-white line-clamp-2">'+escapeHtml(p.name)+'</h2></a><p class="mt-2 text-sm text-gray-500 dark:text-slate-400 line-clamp-2">'+escapeHtml(publicProductSummary(p))+'</p><div class="mt-auto pt-3"><span class="text-sm text-gray-500 dark:text-slate-400">'+(p.variants?.length?'A partir de ':'')+'</span><span class="text-2xl font-bold text-gray-900 dark:text-white">'+escapeHtml(currency(effectiveProductPrice(p)))+'</span><p class="text-xs font-bold text-gray-500 dark:text-slate-400">'+label+'</p></div></div></article>';
    }).join('')+'</div></div></section>' : '<p class="container mx-auto max-w-6xl px-4 py-8">Ainda não existem produtos publicados nesta categoria.</p>')+
    '<nav class="container mx-auto max-w-6xl px-4 py-4 flex flex-wrap gap-4 text-sm text-primary" aria-label="Categorias relacionadas">'+related.map(p=>'<a href="'+p.path+'">'+escapeHtml(p.label)+'</a>').join('')+'</nav></main>';
  return template.replace(/<!-- SEO & Metadata -->[\s\S]*?<!-- Mobile App Standalone Mode -->/,()=>head+'\n<!-- Mobile App Standalone Mode -->')
    .replace(/<!-- Open Graph \/ Facebook \/ Telegram -->[\s\S]*?<!-- Favicon & App Icons -->/,'<!-- Favicon & App Icons -->')
    .replace(/<div id="root">[\s\S]*?<\/div>/,()=>'<div id="root">'+content+'</div>')
    .replace('</head>',()=>'<script type="application/json" id="'+INITIAL_PUBLIC_CATALOG_ID+'">'+safeJson(products.filter(p=>!p.isPrivate))+'</script></head>');
}
