/** Shared by the authenticated image endpoint and the export client. The
 * request identifies a catalogue record and index, never an arbitrary URL. */
export function cataloguePhotoUrls(product: {image?: unknown; images?: unknown; variants?: unknown}): string[] {
  const variants = Array.isArray(product.variants) ? product.variants : [];
  return [...new Set([product.image, ...(Array.isArray(product.images) ? product.images : []),
    ...variants.map(v => v?.image)].filter((value): value is string => typeof value === 'string' && !!value.trim()).map(s => s.trim()))].slice(0,100);
}
export type CataloguePhotoRef = {productId: number; photoIndex: number};
export function cataloguePhotoReferences(products: readonly (Parameters<typeof cataloguePhotoUrls>[0] & {id: number})[]) {
  const refs = new Map<string,CataloguePhotoRef>();
  for (const product of products) {
    if (!Number.isSafeInteger(product.id) || product.id <= 0) continue;
    cataloguePhotoUrls(product).forEach((url,photoIndex) => {if (!refs.has(url)) refs.set(url,{productId:product.id,photoIndex});});
  }
  return refs;
}

// Only known shop media sources, not arbitrary URLs or redirect targets.
export function allowedRecapMediaUrl(input: string): URL | null {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (url.hostname === 'firebasestorage.googleapis.com') {
      const match = /^\/v0\/b\/(allshop-store-70851\.(?:firebasestorage\.app|appspot\.com))\/o\/(.+)$/.exec(url.pathname);
      if (!match || !/^(?:products_public|products)\/[\s\S]+$/.test(decodeURIComponent(match[2])) || url.searchParams.get('alt') !== 'media') return null;
      return url;
    }
    if (['i.imgur.com','ae01.alicdn.com','ae-pic-a1.aliexpress-media.com','ae-pic-a2.aliexpress-media.com','img.alicdn.com','img.kwcdn.com','cdn.shopify.com'].includes(url.hostname)) return url;
  } catch { /* malformed URL */ }
  return null;
}
