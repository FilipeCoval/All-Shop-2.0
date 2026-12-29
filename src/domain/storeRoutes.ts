import { catalogPage } from './catalogSeo.js';
export const STORE_ORIGIN = 'https://www.all-shop.net';
export const productPath = (id: number | string) => '/p/' + encodeURIComponent(String(id));
export const validProductId = (id: unknown): id is string => typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id));

export function readStoreRoute(location: Pick<Location, 'pathname' | 'hash'>): string {
  const hash = location.hash;
  if (hash && hash !== '#') return hash.replace(/^#\/product\//, '#product/');
  const category = catalogPage(location.pathname);
  if (category) return '#catalog' + category.path;
  const match = location.pathname.match(/^\/(?:p|product)\/([^/]+)\/?$/);
  if (match) return '#product/' + match[1];
  return location.pathname === '/' || location.pathname === '/index.html' ? '#/' : '#not-found';
}

// Keep legacy hash navigation and referral parameters while giving public products
// an ordinary URL. Native Capacitor still uses its existing hash router.
export function normalizedStoreUrl(location: Pick<Location, 'pathname' | 'hash' | 'search'>): string | null {
  const route = readStoreRoute(location);
  const match = route.match(/^#product\/([^?]+)(?:\?(.*))?$/);
  if (match && validProductId(match[1])) {
    const params = new URLSearchParams(location.search);
    if (location.hash && location.pathname !== productPath(match[1])) params.delete('variant');
    new URLSearchParams(match[2] || '').forEach((value, key) => {
      if (!params.has(key)) params.set(key, value);
    });
    const target = productPath(match[1]) + (params.size ? '?' + params.toString() : '');
    return target === location.pathname + location.search + location.hash ? null : target;
  }
  if (location.hash && (/^\/(?:p|product)\//.test(location.pathname) || catalogPage(location.pathname))) {
    const params = new URLSearchParams(location.search);
    params.delete('variant');
    return '/' + (params.size ? '?' + params.toString() : '') + location.hash;
  }
  return null;
}


// Only plain canonical public paths qualify for in-app navigation.
// Other URLs (including variants, referrals, admin and external links) keep
// their normal browser behavior.
export function storeNavigationPath(href: string, origin: string): string | null {
  let url: URL;
  try { url = new URL(href, origin); } catch { return null; }
  if (url.origin !== origin || url.search || url.hash) return null;
  if (url.pathname === '/') return '/';
  const page = catalogPage(url.pathname);
  if (page) return page.path;
  const product = url.pathname.match(/^\/p\/([^/]+)\/?$/);
  return product && validProductId(product[1]) ? productPath(product[1]) : null;
}
