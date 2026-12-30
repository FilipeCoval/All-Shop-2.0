import type { Product } from '../../types.js';

export const INITIAL_PUBLIC_CATALOG_ID = 'initial-public-catalog';

export function parseInitialPublicCatalog(value: unknown): Product[] | null {
  if (!Array.isArray(value) || value.length > 2000 || !value.every(product => product &&
    Number.isSafeInteger(product.id) && product.id > 0 && typeof product.name === 'string' &&
    product.name.trim() && product.isPrivate !== true)) return null;
  return value as Product[];
}

export function initialPublicCatalog(): Product[] | null {
  if (typeof document === 'undefined') return null;
  const data = document.getElementById(INITIAL_PUBLIC_CATALOG_ID)?.textContent;
  if (!data) return null;
  try { return parseInitialPublicCatalog(JSON.parse(data)); }
  catch { return null; }
}
