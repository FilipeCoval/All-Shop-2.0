import type { Product } from '../../types';
import { isFilamentProduct } from './filamentRequest.js';

type CatalogProduct = Pick<Product, 'name' | 'category' | 'description' | 'specs' | 'isPrivate'>;

export const normalizeCatalogText = (value: string) => String(value ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const FILAMENT_MATERIALS = ['PLA', 'PLA+', 'PETG', 'TPU', 'ABS', 'ASA', 'Outros'] as const;
export type FilamentMaterial = typeof FILAMENT_MATERIALS[number];
type FilamentFacets = { material: FilamentMaterial; brand: string };

function normalizedMaterial(value: string) {
  return normalizeCatalogText(value)
    .replace(/\bfilamentos\b/g, 'filamento')
    .replace(/\bpla\s*(?:\+|plus\b)/g, 'pla+')
    .replace(/\b(?:pteg|pet[- ]g)\b/g, 'petg');
}

function materialFrom(value: string): FilamentMaterial | undefined {
  const token = normalizedMaterial(value).match(/\b(?:pla\+|(?:pla|petg|tpu|abs|asa)\b)/)?.[0];
  return FILAMENT_MATERIALS.find(material => material.toLowerCase() === token);
}

export function filamentFacets(product: CatalogProduct): FilamentFacets | null {
  if (!isFilamentProduct(product)) return null;
  const name = normalizeCatalogText(product.name);
  if (/\b(?:para|de) filamentos?\b/.test(name) && !/^rolos? de filamento\b/.test(name)) return null;
  const specs = new Map<string, string>();
  for (const [key, value] of Object.entries(product.specs ?? {})) {
    if (typeof value === 'string' && value.trim()) specs.set(normalizeCatalogText(key).replace(/\s*\/\s*/g, '/'), value.trim());
  }
  const [combinedBrand, combinedMaterial] = (specs.get('marca/material') ?? '').split('/').map(part => part.trim());
  const material = materialFrom(specs.get('material') || combinedMaterial || '') ?? materialFrom(name);
  if (!material && !/^filamentos?\b/.test(name)) return null;
  const brand = specs.get('marca') || (combinedMaterial && combinedBrand)
    || product.name.match(/\b(?:sunlu|elegoo|esun|anycubic|eryone)\b/i)?.[0].toUpperCase() || '';
  return { material: material ?? 'Outros', brand };
}

export function matchesCatalogSearch(product: CatalogProduct, query: string, facets = filamentFacets(product)): boolean {
  const term = normalizedMaterial(query);
  if (!term) return true;
  const text = normalizedMaterial([product.name, product.description, product.category, facets?.brand, facets?.material].join(' '));
  return term.split(/\s+/).every(word => {
    const material = materialFrom(word);
    if (material && word === material.toLowerCase()) {
      return facets?.material === material || (material === 'PLA' && facets?.material === 'PLA+');
    }
    return text.includes(word);
  });
}

export function catalogSuggestions(products: Product[], query: string) {
  if (query.trim().length < 2) return [];
  return products.filter(product => !product.isPrivate && matchesCatalogSearch(product, query)).slice(0, 5);
}
