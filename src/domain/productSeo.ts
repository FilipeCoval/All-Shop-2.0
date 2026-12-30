import type { Product, ProductVariant } from '../../types.js';
import { STORE_ORIGIN, productPath } from './storeRoutes.js';
import { effectiveProductPrice } from './productPricing.js';
import { effectiveProductAvailability } from './productAvailability.js';
import { STANDARD_SHIPPING_COST, isExcludedMerchantRegion, MERCHANT_ISLAND_REGION } from './shipping.js';
import { publicProductSummary } from './productPresentation.js';
import { variantLabel } from './variantLabel.js';

export const HOME_TITLE = 'Filamentos 3D, TV Boxes e Eletrónica | All-Shop';
export const HOME_DESCRIPTION = 'Loja online em Portugal de filamentos para impressão 3D, TV Boxes, cabos, carregadores e acessórios de eletrónica. Consulte os preços e a disponibilidade.';
export const SHARE_IMAGE = STORE_ORIGIN + '/brand/all-shop-share-1200x630.png';
const clean = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim();

export function productDescription(product: Product, variant?: ProductVariant) {
  return [clean(variant?.description), clean(product.description)].filter(Boolean).join(' ')
    || publicProductSummary(product) || clean(product.name);
}

export function absoluteImage(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  try {
    const url = new URL(value, STORE_ORIGIN);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch { return undefined; }
}

export function productMetadata(product: Product, variant?: ProductVariant) {
  const name = product.name + (variant ? ' — ' + variantLabel(variant) : '');
  const raw = productDescription(product, variant);
  const description = raw.length > 160 ? raw.slice(0, 157).replace(/\s+\S*$/, '') + '…' : raw;
  return { title: name + ' | All-Shop', description, image: absoluteImage(variant?.image) || absoluteImage(product.image) || SHARE_IMAGE,
    canonical: STORE_ORIGIN + productPath(product.id) };
}

export const variantUrl = (product: Product, name: string) =>
  STORE_ORIGIN + productPath(product.id) + '?' + new URLSearchParams({ variant: name }).toString();

export const findSeoVariant = (product: Product, name: unknown) =>
  typeof name === 'string' ? product.variants?.find(v => v.name === name) : undefined;

const normalized = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function specification(product: Product, key: string) {
  const value = Object.entries(product.specs ?? {}).find(([k]) => normalized(k).replace(/\s*\/\s*/g, '/') === key)?.[1];
  return typeof value === 'string' ? clean(value) : '';
}

export function brandName(product: Product) {
  return specification(product, 'marca') || specification(product, 'marca/material').split('/')[0].trim()
    || product.name.match(/\b(?:sunlu|elegoo|esun|eryone|anycubic|xiaomi|h96|tanix|ugreen|baseus|anker|acer|lenovo|redmi|vention|cabletime|sitecom)\b/i)?.[0] || '';
}

export function identifiers(value: Product | ProductVariant, fallback: string) {
  const fields = value as unknown as Record<string, unknown>;
  const sku = typeof fields.sku === 'string' && fields.sku.trim() ? fields.sku.trim() : fallback;
  const raw = [fields.gtin, fields.ean, fields.gtin13, fields.gtin14, fields.gtin12, fields.gtin8].find(v=>typeof v==='string' && /^(?:\d{8}|\d{12,14})$/.test(v));
  const code = typeof raw === 'string' ? raw : '';
  const valid = code && [...code].reverse().reduce((sum,d,i)=>sum + Number(d)*(i%2===0?1:3),0)%10===0;
  return {sku, ...(valid ? {gtin:code} : {})};
}
export function variantDimension(product: Product) {
  const label = normalized(product.variantLabel ?? '');
  if (/^(cor|cores|color|colour)$/.test(label)) return 'color';
  if (/^(tamanho|tamanhos|size)$/.test(label)) return 'size';
  if (/^(material|materiais)$/.test(label)) return 'material';
  return undefined;
}

function offer(product: Product, url: string, variant?: ProductVariant, region?: string) {
  const price = variant ? variant.price : effectiveProductPrice(product);
  if (!Number.isFinite(price) || price <= 0) return undefined;
  const stock = variant ? variant.stock ?? 0 : product.stock;
  const excluded = isExcludedMerchantRegion(region);
  const available = !excluded && effectiveProductAvailability(product, stock) === 'AVAILABLE';
  // A reserved future allocation is not saleable physical stock. Do not
  // advertise an ordinary in-stock merchant offer for a deposit-only preorder.
  return { '@type': 'Offer', url, priceCurrency: 'EUR', price,
    availability: 'https://schema.org/' + (available ? 'InStock' : 'OutOfStock'), seller: {'@id': STORE_ORIGIN + '/#organization'},
    ...(!excluded ? {shippingDetails: {'@type':'OfferShippingDetails',shippingDestination:{'@type':'DefinedRegion',addressCountry:'PT'},shippingRate:{'@type':'MonetaryAmount',value:STANDARD_SHIPPING_COST,currency:'EUR'}}} : {}) };
}

export function productStructuredData(product: Product, reviews: readonly { rating: number }[] = [], region?: string) {
  const canonical = STORE_ORIGIN + productPath(product.id);
  const regionalUrl = (url:string) => isExcludedMerchantRegion(region) ? url + (url.includes('?') ? '&' : '?') + 'region_id=' + MERCHANT_ISLAND_REGION : url;
  const brand = brandName(product);
  const image = absoluteImage(product.image);
  const images = [...new Set([image, ...(product.images ?? []).map(absoluteImage), ...(product.variants ?? []).map(v=>absoluteImage(v.image))].filter(Boolean))];
  const ratings = reviews.map(r => r.rating).filter(n => Number.isFinite(n) && n >= 1 && n <= 5);
  const base = {
    name: product.name, description: productDescription(product),
    ...(images.length ? { image: images } : {}),
    ...(brand ? { brand: { '@type': 'Brand', name: brand } } : {}),
    ...(product.category ? { category: product.category } : {}),
    ...(ratings.length ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number((ratings.reduce((a,b) => a+b, 0) / ratings.length).toFixed(1)), reviewCount: ratings.length } } : {}),
  };
  if (!product.variants?.length) return {
    '@context': 'https://schema.org', '@type': 'Product', '@id': canonical + '#product',
    ...base, url: canonical, ...identifiers(product,String(product.id)), offers: offer(product, regionalUrl(canonical), undefined, region)
  };
  const dimension = variantDimension(product);
  return {
    '@context': 'https://schema.org', '@type': 'ProductGroup', '@id': canonical + '#product',
    ...base, url: canonical, productGroupID: String(product.id),
    ...(dimension ? { variesBy: ['https://schema.org/' + dimension] } : {}),
    hasVariant: product.variants.map(variant => {
      const url = regionalUrl(variantUrl(product, variant.name));
      const variantImage = absoluteImage(variant.image) || image;
      return {
        '@type': 'Product', '@id': url + '#product', name: product.name + ' — ' + variantLabel(variant),
        description: productDescription(product, variant), url,
        ...identifiers(variant,String(product.id) + '-' + encodeURIComponent(variant.name)),
        ...(variantImage ? { image: variantImage } : {}),
        ...(brand ? { brand: { '@type': 'Brand', name: brand } } : {}),
        ...(dimension ? { [dimension]: variantLabel(variant) } : {}),
        offers: offer(product, url, variant, region)
      };
    })
  };
}
