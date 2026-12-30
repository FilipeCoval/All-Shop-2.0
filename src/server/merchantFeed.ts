import { createHash } from 'node:crypto';
import type { Product, ProductVariant } from '../../types.js';
import { STORE_ORIGIN, productPath, validProductId } from '../domain/storeRoutes.js';
import { absoluteImage, brandName, identifiers, productDescription, variantDimension, variantUrl } from '../domain/productSeo.js';
import { effectiveProductPrice } from '../domain/productPricing.js';
import { effectiveProductAvailability } from '../domain/productAvailability.js';
import { withFilamentImageCutout } from '../domain/filamentImageOverrides.js';
import { storeImage } from '../domain/storeImages.js';
import { escapeHtml } from './publicSeo.js';
import { MERCHANT_ISLAND_REGION } from '../domain/shipping.js';
import { variantLabel } from '../domain/variantLabel.js';

const clean = (value: unknown) => typeof value === 'string'
  ? value.replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/\s+/g,' ').trim() : '';
const limit = (s: string, n: number) => Array.from(s).slice(0,n).join('');
const tag = (key: string, value: string) => '<g:' + key + '>' + escapeHtml(value) + '</g:' + key + '>';
const normalized = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const color = /^(?:preto|branco|cinza|cinzento|vermelho|azul|verde|amarelo|bege|laranja|ciano|rosa|roxo|dourado|prateado|transparente|castanho|multicolor)(?:\s+(?:claro|escuro|celeste|neon|silk|metalizado))?$/;
const length = /^\d+(?:[.,]\d+)?\s*(?:m|metros?|cm|mm)$/;
const option = (name:string, value:string) => '<g:variant_option>' + tag('name',name) + tag('value',value) + '</g:variant_option>';
function dimensions(product:Product, variant:ProductVariant) {
  const values = product.variants!.map(v=>normalized(clean(v.name)));
  const value = clean(variantLabel(variant));
  const parts = value.split('|').map(v=>v.trim());
  if (parts.length === 2 && color.test(normalized(parts[1])) &&
      values.every(v=>v.split('|').length===2 && color.test(v.split('|')[1].trim()))) {
    return { color:parts[1], xml:tag('color',parts[1])+option('Conector',parts[0])+option('Cor',parts[1]) };
  }
  const dimension = variantDimension(product) ??
    (values.every(v=>color.test(v)) ? 'color' : values.every(v=>length.test(v)) ? 'size' : undefined);
  const label = dimension === 'color' ? 'Cor' : dimension === 'size' ? 'Tamanho' : dimension === 'material' ? 'Material' :
    clean(product.variantLabel) || 'Opção';
  return { color: dimension==='color' ? value : undefined,
    xml: (dimension ? tag(dimension,value) : '') + option(label,value) };
}
function imageLink(source:unknown) {
  const image = absoluteImage(source);
  return image && absoluteImage(storeImage(image,true));
}
function actualCondition(product: Product) {
  const condition = normalized(clean((product as unknown as Record<string,unknown>).condition));
  return /^(used|usado|semi-novo)$/.test(condition) ? 'used' :
    /^(refurbished|recondicionado)$/.test(condition) ? 'refurbished' : 'new';
}
export const merchantItemId = (product:Product, variant?:ProductVariant) =>
  String(product.id) + (variant ? '-' + createHash('sha256').update(variant.name).digest('hex').slice(0,20) : '');

export function merchantFeed(products: readonly Product[], now = Date.now()) {
  const items = new Map<string,string>();
  const omitted: string[] = [];
  for (const original of products) {
    if (original.isPrivate || original.isFreebie || !validProductId(String(original.id))) continue;
    const product = typeof original.image === 'string' ? withFilamentImageCutout(original) : original;
    const variants = product.variants?.length ? product.variants : [undefined];
    for (const variant of variants) {
      const id = merchantItemId(product,variant);
      const name = clean(product.name);
      const variantName = clean(variantLabel(variant));
      const dim = variant ? dimensions(product,variant) : undefined;
      // Do not substitute the parent photo for a different colour.
      const image = imageLink(variant?.image) || (!dim?.color ? imageLink(product.image) : undefined);
      const price = variant ? variant.price : effectiveProductPrice(product,now);
      if (!name || (variant && !variantName) || !image || !Number.isFinite(price) || price <= 0) {
        omitted.push(id); continue;
      }
      const suffix = variant ? ' — ' + limit(variantName,100) : '';
      const title = limit(name,150-Array.from(suffix).length) + suffix;
      const description = limit(clean(productDescription(product,variant)),5000) || title;
      const url = variant ? variantUrl(product,variant.name) : STORE_ORIGIN+productPath(product.id);
      const availability = effectiveProductAvailability(product,variant ? variant.stock ?? 0 : product.stock)==='AVAILABLE' ? 'in_stock' : 'out_of_stock';
      const brand = clean(brandName(product));
      const gtin = identifiers(variant ?? product,id).gtin;
      const fields = (variant ?? product) as unknown as Record<string,unknown>;
      const mpn = clean(fields.mpn);
      const category = clean(product.category);
      const xml = '<item>' + tag('id',id) + tag('title',title) + tag('description',description) +
        tag('link',url) + tag('image_link',image) + tag('price',price.toFixed(2)+' EUR') +
        tag('availability',availability) + tag('condition',actualCondition(product)) +
        (brand ? tag('brand',brand) : '') + (gtin ? tag('gtin',gtin) : '') + (mpn ? tag('mpn',mpn) : '') +
        (category ? tag('product_type',category) : '') +
        (variant ? tag('item_group_id',String(product.id))+tag('item_group_title',limit(name,150))+dim!.xml : '') +
        '</item>';
      if (items.has(id)) { omitted.push(id); continue; }
      items.set(id,xml);
    }
  }
  return {
    count:items.size, omitted, ids:[...items.keys()],
    xml:'<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>\n'+
      '<title>All-Shop — Portugal</title><link>'+STORE_ORIGIN+'/</link><description>Catálogo público All-Shop</description>\n'+
      [...items.values()].join('\n')+'\n</channel></rss>\n'
  };
}

// A separate regional inventory feed overrides only availability in the excluded
// archipelagos; the primary stock and prices remain unchanged.
export function merchantRegionalFeed(products: readonly Product[], now = Date.now()) {
  const { ids, count, omitted } = merchantFeed(products, now);
  const items = ids.map(id=>'<item>'+tag('id',id)+tag('region_id',MERCHANT_ISLAND_REGION)+tag('availability','out_of_stock')+'</item>');
  return {count, omitted, xml:'<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>\n'+
    '<title>All-Shop — disponibilidade regional</title><link>'+STORE_ORIGIN+'/</link><description>Sem entrega nos Açores e Madeira</description>\n'+items.join('\n')+'\n</channel></rss>\n'};
}
