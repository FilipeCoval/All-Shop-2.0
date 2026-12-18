import { collection, getDocs, onSnapshot } from 'firebase/firestore';
import { firestore } from '../../lib/firebase';
import type { Product, ProductReview } from '../../types/domain';
import type { AdminAuditEntry, AdminCoupon, AdminOrder, AdminSnapshot, AdminUser, ImportShipment, InventoryLot, ProductRequest, StockAlert, StockReservation, StoreCategory, SupportTicket } from './adminTypes';
import { supportTicketActivity } from './supportConversation';
import { loadAfterSales } from './adminMutations';
import type { AfterSalesCase } from '../../domain/afterSales';

const getCollection = async <T>(name: string): Promise<T[]> => {
  if (!firestore) throw new Error('Firebase não configurado.');
  const snapshot = await getDocs(collection(firestore, name));
  return snapshot.docs.map((document) => ({ id: document.id, ...document.data() }) as T);
};

export async function loadAdminSnapshot(): Promise<AdminSnapshot> {
  const [products, reviews, lots, reservations, orders, users, coupons, tickets, imports, requests, categories, audit, stockAlerts, afterSalesResult, storeReviews] = await Promise.all([
    getCollection<Product>('products_public'),
    getCollection<ProductReview>('reviews'),
    getCollection<InventoryLot>('products_inventory'),
    getCollection<StockReservation>('stock_reservations'),
    getCollection<AdminOrder>('orders'),
    getCollection<AdminUser>('users'),
    getCollection<AdminCoupon>('coupons'),
    getCollection<SupportTicket>('support_tickets'),
    getCollection<ImportShipment>('import_shipments'),
    getCollection<ProductRequest>('product_requests'),
    getCollection<StoreCategory>('store_categories'),
    getCollection<AdminAuditEntry>('admin_audit_log').catch(() => []),
    getCollection<StockAlert>('stock_alerts').catch(() => []),
    loadAfterSales(),
    getCollection<AdminSnapshot['storeReviews'][number]>('store_reviews'),
  ]);

  return {
    storeReviews: storeReviews.sort((a, b) => new Date(b.date ?? 0).getTime() - new Date(a.date ?? 0).getTime()),
    afterSales: afterSalesResult.cases as AfterSalesCase[],
    products: products
      .map((product) => ({
        ...product,
        id: Number(product.id),
        stock: Math.max(0, Number(product.stock ?? 0)),
      }))
      .filter((product) => Number.isFinite(product.id) && product.id > 0 && Boolean(product.name)),
    reviews: reviews
      .map((review) => {
        const rating = Number(review.rating);
        return {
          ...review,
          productId: Number(review.productId),
          rating: Number.isFinite(rating) ? Math.min(5, Math.max(1, rating)) : 1,
        };
      })
      .filter((review) => Number.isFinite(review.productId) && review.productId > 0)
      .sort((a, b) => new Date(b.date ?? 0).getTime() - new Date(a.date ?? 0).getTime()),
    lots: lots.map((lot) => ({
      ...lot,
      publicProductId: lot.publicProductId == null ? undefined : Number(lot.publicProductId),
      quantityBought: Math.max(0, Number(lot.quantityBought ?? 0)),
      quantitySold: Math.max(0, Number(lot.quantitySold ?? 0)),
    })),
    reservations,
    orders: orders
      .map((order) => ({
        ...order,
        status: order.status || 'Pendente',
        total: Math.max(0, Number(order.total ?? 0)),
      }))
      .sort((a, b) => {
        const right = new Date(b.date ?? 0).getTime();
        const left = new Date(a.date ?? 0).getTime();
        return (Number.isFinite(right) ? right : 0) - (Number.isFinite(left) ? left : 0);
      }),
    users: users.filter((user) => !user.isMerged),
    coupons,
    tickets,
    imports,
    requests,
    categories: categories.sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0)),
    // O histórico é um registo, não uma lista de alertas: não descartamos os
    // eventos antigos. A secção própria permite filtrá-los e pesquisá-los.
    audit: audit.sort((a, b) => timestampMillis(b.createdAt) - timestampMillis(a.createdAt)),
    stockAlerts: stockAlerts
      .map((alert) => ({ ...alert, productId: alert.productId == null ? undefined : Number(alert.productId) }))
      .filter((alert) => Boolean(alert.email) && Number.isFinite(alert.productId))
      .sort((a, b) => timestampMillis(b.date as AdminAuditEntry['createdAt']) - timestampMillis(a.date as AdminAuditEntry['createdAt'])),
  };
}

export function subscribeSupportTickets(onChange: (tickets: SupportTicket[]) => void, onError?: (cause: Error) => void) {
  if (!firestore) throw new Error('Firebase não configurado.');
  return onSnapshot(collection(firestore, 'support_tickets'), (snapshot) => {
    const tickets = snapshot.docs
      .map((document) => ({ id: document.id, ...document.data() }) as SupportTicket)
      .sort((left, right) => supportTicketActivity(right) - supportTicketActivity(left));
    onChange(tickets);
  }, (cause) => onError?.(cause));
}
function timestampMillis(value: AdminAuditEntry['createdAt']) {
  if (!value) return 0;
  if (typeof value === 'string') return new Date(value).getTime() || 0;
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  return Number(value.seconds ?? 0) * 1000;
}
