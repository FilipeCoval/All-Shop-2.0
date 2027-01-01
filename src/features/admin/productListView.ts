import type { Product } from '../../types/domain';
import type { StockGroup } from './adminTypes';
import { variantLabel } from '../../domain/variantLabel';

export type StockFilter = 'all' | 'free' | 'empty' | 'reserved' | 'incoming';
export type VisibilityFilter = 'all' | 'public' | 'private';
export type ProductSort = 'name-asc' | 'name-desc' | 'free-asc' | 'free-desc' | 'reserved-desc' | 'incoming-desc' | 'price-asc' | 'price-desc';
export type ProductFilters = { stock: StockFilter; visibility: VisibilityFilter; category: string; sort: ProductSort };
export const defaultProductFilters: ProductFilters = { stock: 'all', visibility: 'all', category: '', sort: 'name-asc' };
const collator = new Intl.Collator('pt-PT', { sensitivity: 'base', numeric: true });
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt').trim();

// Read the same computed groups as the table. Published stock and manual shop
// availability modes must not replace the real Livre/Reserva/A caminho values.
export function selectProductList(products: Product[], groups: StockGroup[], search: string, filters: ProductFilters): Product[] {
  const byId = new Map(groups.map(group => [group.productId, group]));
  const query = normalize(search);
  const quantity = (product: Product, key: 'available' | 'reserved' | 'incoming') => byId.get(product.id)?.[key] ?? 0;
  const visible = products.filter(product => {
    if (filters.visibility === 'private' && !product.isPrivate || filters.visibility === 'public' && product.isPrivate) return false;
    if (filters.category && product.category !== filters.category) return false;
    if (query && !normalize([product.name, product.category, String(product.id), ...(product.variants ?? []).map(variant => `${variant.name} ${variantLabel(variant)}`)].join(' ')).includes(query)) return false;
    if (filters.stock === 'free' && quantity(product, 'available') <= 0) return false;
    if (filters.stock === 'empty' && quantity(product, 'available') > 0) return false;
    if (filters.stock === 'reserved' && quantity(product, 'reserved') <= 0) return false;
    if (filters.stock === 'incoming' && quantity(product, 'incoming') <= 0) return false;
    return true;
  });
  return visible.sort((a, b) => {
    const name = collator.compare(a.name, b.name);
    let order = 0;
    switch (filters.sort) {
      case 'name-desc': order = -name; break;
      case 'free-asc': order = quantity(a, 'available') - quantity(b, 'available'); break;
      case 'free-desc': order = quantity(b, 'available') - quantity(a, 'available'); break;
      case 'reserved-desc': order = quantity(b, 'reserved') - quantity(a, 'reserved'); break;
      case 'incoming-desc': order = quantity(b, 'incoming') - quantity(a, 'incoming'); break;
      case 'price-asc': order = a.price - b.price; break;
      case 'price-desc': order = b.price - a.price; break;
      default: order = name;
    }
    return order || name || a.id - b.id;
  });
}
