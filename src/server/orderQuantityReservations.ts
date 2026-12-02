import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { makeReservationId, normaliseVariant, syncInventoryReservedSummary, toReservationRecord } from '../../services/server/stock-utils.js';
import { projectPublicStock, type ReservationData } from './stockProjection.js';

export const QUANTITY_RESERVATION_MODE = 'QUANTITY';
// Confirmed orders are not abandoned carts. Only cancellation/fulfillment releases these holds.
export const ORDER_HOLD_EXPIRY = Date.UTC(9999, 0, 1);
export const ownsOrderHold = (reservation: ReservationData, orderId: string) =>
  String(reservation.orderId ?? '').replace(/^#+/, '') === orderId.replace(/^#+/, '')
  && (reservation.kind === 'ORDER' || reservation.ownerKey === `order:${orderId}`);

export function orderQuantityHolds(orderId: string, items: Array<{ productId?: number; quantity?: number; selectedVariant?: string; isCustom?: boolean }>) {
  const grouped = new Map<string, ReservationData & { id: string; quantity: number }>();
  for (const item of items) {
    if (item.isCustom) continue;
    const productId = Number(item.productId), quantity = Number(item.quantity);
    if (!Number.isSafeInteger(productId) || productId <= 0 || !Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Artigo inválido para reserva de stock.');
    const variantKey = normaliseVariant(item.selectedVariant);
    const ownerKey = `order:${orderId}`;
    const id = `order_${makeReservationId(ownerKey, productId, variantKey)}`;
    const previous = grouped.get(id);
    grouped.set(id, { id, productId, quantity: quantity + (previous?.quantity ?? 0), variantKey, variantName: String(item.selectedVariant ?? ''), ownerKey, orderId, kind: 'ORDER', expiresAt: ORDER_HOLD_EXPIRY });
  }
  return [...grouped.values()];
}

export function reduceOrderHolds(reservations: ReservationData[], orderId: string, items: Array<{ productId: number; quantity: number; selectedVariant?: string }>) {
  const remaining = reservations.map(r => ({ ...r }));
  const changed: ReservationData[] = [];
  for (const item of items) {
    let needed = item.quantity;
    for (const hold of remaining) {
      if (!ownsOrderHold(hold, orderId) || Number(hold.productId) !== item.productId || normaliseVariant(hold.variantKey ?? hold.variantName) !== normaliseVariant(item.selectedVariant)) continue;
      const release = Math.min(needed, Number(hold.quantity ?? 0));
      if (!release) continue;
      hold.quantity = Number(hold.quantity) - release;
      needed -= release;
      if (!changed.includes(hold)) changed.push(hold);
    }
    if (needed > 0) throw new Error('A reserva desta encomenda não corresponde à quantidade pedida. Atualize os dados antes de continuar.');
  }
  return { remaining: remaining.filter(r => Number(r.quantity) > 0), changed };
}

// Read phase is separated so callers can finish all transaction reads before any write.
export async function prepareQuantityRelease(tx: Transaction, database: Firestore, orderId: string, items: Array<{ productId: number; quantity: number; selectedVariant?: string }>) {
  return Promise.all([...new Set(items.map(i => i.productId))].map(async productId => {
    const productRef = database.collection('products_public').doc(String(productId));
    const [product, lots, reservations] = await Promise.all([
      tx.get(productRef),
      tx.get(database.collection('products_inventory').where('publicProductId', '==', productId)),
      tx.get(database.collection('stock_reservations').where('productId', '==', productId)),
    ]);
    if (!product.exists) throw new Error('O produto da reserva já não existe.');
    const reduced = reduceOrderHolds(reservations.docs.map(d => ({ ...d.data(), id: d.id })), orderId, items.filter(i => i.productId === productId));
    return { productId, productRef, product, lots, ...reduced };
  }));
}

export function applyQuantityRelease(tx: Transaction, database: Firestore, contexts: Awaited<ReturnType<typeof prepareQuantityRelease>>) {
  for (const context of contexts) {
    for (const hold of context.changed) {
      const ref = database.collection('stock_reservations').doc(String(hold.id));
      if (Number(hold.quantity) > 0) tx.update(ref, { quantity: hold.quantity });
      else tx.delete(ref);
    }
    const active = context.remaining.map(r => toReservationRecord({ id: r.id, data: () => r } as any)).filter((r): r is NonNullable<typeof r> => !!r && r.expiresAtMs > Date.now());
    syncInventoryReservedSummary(tx, context.lots.docs, active);
    tx.update(context.productRef, { ...projectPublicStock(context.productId, context.product.data()!, context.lots.docs.map(d => ({ ...d.data(), id: d.id })), context.remaining), stockUpdatedAt: FieldValue.serverTimestamp() });
  }
}
