import type { Category } from '../../types';
import { storeCategorySnapshot } from './storeCategorySnapshot';

export const CATEGORY_DATA_ID = 'initial-store-categories';

export function validStoreCategories(value: unknown): value is Category[] {
  return Array.isArray(value) && value.length <= 500 && value.every(cat =>
    cat && typeof cat.name === 'string' && cat.name.trim() &&
    typeof cat.image === 'string' && /^(https?:\/\/|\/(?!\/))/.test(cat.image) &&
    (cat.id === undefined || typeof cat.id === 'string') &&
    (cat.order === undefined || (typeof cat.order === 'number' && Number.isFinite(cat.order))));
}

export function initialStoreCategories(): Category[] {
  if (typeof document !== 'undefined') {
    const data = document.getElementById(CATEGORY_DATA_ID)?.textContent;
    if (data) {
      try {
        const categories: unknown = JSON.parse(data);
        if (validStoreCategories(categories)) return categories;
      } catch { /* A damaged/missing bootstrap must not prevent the store opening. */ }
    }
  }
  return storeCategorySnapshot;
}

export function categoryCarouselItems(categories: Category[]) {
  const items = [
    { name: 'Todas', image: 'https://images.unsplash.com/photo-1519389950473-47ba0277781c?auto=format&fit=crop&q=80' },
    ...categories.filter(cat => cat.name !== 'Todas'),
  ];
  return [...items.map(cat => ({ ...cat, duplicate: false })),
    ...(items.length > 1 ? items.map(cat => ({ ...cat, duplicate: true })) : [])];
}
