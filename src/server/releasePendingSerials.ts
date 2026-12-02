import { FieldValue, type DocumentData, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { ApiError } from './adminAuth.js';
import { adminAuditEntry } from './adminAudit.js';
import { orderQuantityHolds, ownsOrderHold, QUANTITY_RESERVATION_MODE } from './orderQuantityReservations.js';
import { inventoryLotSoldQuantity } from '../domain/inventoryReceipt.js';
import { normaliseVariant, syncInventoryReservedSummary, toReservationRecord } from '../../services/server/stock-utils.js';
import { projectPublicStock } from './stockProjection.js';

const cleanId = (id: unknown) => String(id ?? '').replace(/^#+/, '');
export function planReleasePendingSerials(orderId: string, order: DocumentData, lots: DocumentData[]) {
  if (!['Pendente', 'Processamento', 'Pago', 'Levantamento em Loja'].includes(order.status)
    || order.fulfillmentStatus === 'COMPLETED' || order.fulfilledAt || order.trackingNumber
    || order.preorder?.kind === 'PREORDER' || Number(order.afterSalesCount ?? 0) > 0) {
    throw new ApiError(409, 'Só é possível libertar a escolha de S/N antes da expedição ou entrega.');
  }
  if (order.stockReservationMode === QUANTITY_RESERVATION_MODE && order.stockDeducted === false) return null;
  if (order.stockDeducted !== true) throw new ApiError(409, 'Esta encomenda não tem um abatimento automático identificado.');
  const items: DocumentData[] = order.packages?.length ? order.packages.flatMap((p: any) => p.items ?? []) : order.items ?? [];
  if (!items.length || order.packages?.some((p: any) => p.trackingNumber || p.fulfilledAt)) throw new ApiError(409, 'Verifique os artigos e os volumes antes de continuar.');
  const holds = orderQuantityHolds(orderId, items);
  const assigned = lots.flatMap(lot => (lot.units ?? []).filter((u: any) => cleanId(u.soldToOrder) === orderId).map((unit: any) => ({ lot, unit })));
  if (assigned.some(({unit}) => unit.status !== 'SOLD')) throw new ApiError(409, 'Existe uma unidade num estado inesperado. A correção foi interrompida.');
  const expectedTotal = holds.reduce((n,h) => n + h.quantity, 0);
  if (!expectedTotal || assigned.length !== expectedTotal || holds.some(h => assigned.filter(({lot}) => Number(lot.publicProductId) === h.productId && normaliseVariant(lot.variant) === h.variantKey).length !== h.quantity)) {
    throw new ApiError(409, 'Não foi possível identificar exatamente os S/N abatidos a esta encomenda. Não foi alterado nenhum stock.');
  }
  const updatedLots = lots.map(lot => {
    const count = assigned.filter(a => a.lot.id === lot.id).length;
    if (!count) return lot;
    const units = lot.units.map((unit: any) => {
      if (cleanId(unit.soldToOrder) !== orderId) return unit;
      const { soldAt: _at, soldToOrder: _order, soldToCustomerName: _name, soldToCustomerEmail: _email, ...rest } = unit;
      return { ...rest, status: 'AVAILABLE' };
    });
    // Preserve historical sold quantities and every other order's identity.
    const quantitySold = Math.max(0, inventoryLotSoldQuantity(lot) - count);
    return { ...lot, units, quantitySold, status: quantitySold >= Number(lot.quantityBought) ? 'SOLD' : quantitySold > 0 ? 'PARTIAL' : 'AVAILABLE' };
  });
  const clearSerials = (item: any) => ({ ...item, unitIds: [], serialNumbers: [] });
  return { holds, updatedLots, orderUpdate: {
    stockDeducted: false, stockReservationMode: QUANTITY_RESERVATION_MODE,
    serialNumbersUsed: [], items: (order.items ?? []).map(clearSerials),
    ...(order.packages?.length ? { packages: order.packages.map((p: any) => ({ ...p, items: (p.items ?? []).map(clearSerials) })) } : {}),
  } };
}

export async function releasePendingSerials(database: Firestore, orderRef: DocumentReference, orderId: string, actor: { uid: string; email: string }) {
  return database.runTransaction(async tx => {
    const orderDoc = await tx.get(orderRef);
    if (!orderDoc.exists) throw new ApiError(404, 'Encomenda não encontrada.');
    const order = orderDoc.data()!;
    const items: DocumentData[] = order.packages?.length ? order.packages.flatMap((p: any) => p.items ?? []) : order.items ?? [];
    const ids = [...new Set(items.filter(i => !i.isCustom).map(i => Number(i.productId)))];
    const contexts = await Promise.all(ids.map(async productId => {
      const productRef = database.collection('products_public').doc(String(productId));
      const [product, lots, reservations] = await Promise.all([
        tx.get(productRef), tx.get(database.collection('products_inventory').where('publicProductId', '==', productId)),
        tx.get(database.collection('stock_reservations').where('productId', '==', productId)),
      ]);
      if (!product.exists) throw new ApiError(409, 'O produto já não existe.');
      return { productId, product, productRef, lots, reservations };
    }));
    const plan = planReleasePendingSerials(orderId, order, contexts.flatMap(c => c.lots.docs.map(d => ({ ...d.data(), id: d.id }))));
    if (!plan) return { changed: false };
    for (const context of contexts) {
      const originalReservations = context.reservations.docs.map(d => ({ ...d.data(), id: d.id }));
      if (originalReservations.some(r => ownsOrderHold(r, orderId))) throw new ApiError(409, 'Já existe uma reserva desta encomenda; verifique antes de reconciliar.');
      const holds = plan.holds.filter(h => h.productId === context.productId);
      const reservations = [...originalReservations, ...holds];
      const lots = plan.updatedLots.filter(l => Number(l.publicProductId) === context.productId);
      for (const doc of context.lots.docs) {
        const next = lots.find(l => l.id === doc.id)!;
        if (JSON.stringify(doc.data().units) !== JSON.stringify(next.units)) {
          tx.update(doc.ref, { units: next.units, quantitySold: next.quantitySold, status: next.status });
          tx.set(database.collection('admin_audit_log').doc(), adminAuditEntry({ action: 'release_pending_serials', actor, target: { type: 'Lote', id: doc.id, label: String(next.name ?? doc.id) }, before: doc.data(), after: next, summary: `Escolha automática de S/N desfeita na encomenda #${orderId}; quantidade continua reservada.`, details: { orderId } }));
        }
      }
      for (const hold of holds) tx.set(database.collection('stock_reservations').doc(hold.id), { ...hold, createdAt: FieldValue.serverTimestamp() });
      const snapshots = context.lots.docs.map(d => ({ id: d.id, ref: d.ref, data: () => lots.find(l => l.id === d.id)! }));
      const records = reservations.map(r => toReservationRecord({ id: r.id, data: () => r } as any)).filter((r): r is NonNullable<typeof r> => !!r && r.expiresAtMs > Date.now());
      syncInventoryReservedSummary(tx, snapshots as any, records);
      tx.update(context.productRef, { ...projectPublicStock(context.productId, context.product.data()!, lots, reservations), stockUpdatedAt: FieldValue.serverTimestamp() });
    }
    const update = { ...plan.orderUpdate, updatedAt: FieldValue.serverTimestamp(), statusHistory: FieldValue.arrayUnion({ status: order.status, date: new Date().toISOString(), notes: 'Escolha automática de S/N removida. A quantidade mantém-se reservada até preparação ou cancelamento.' }) };
    tx.update(orderRef, update);
    tx.set(database.collection('admin_audit_log').doc(), adminAuditEntry({ action: 'release_pending_serials', actor, target: { type: 'Encomenda', id: orderId, label: `#${orderId}` }, before: order, after: { ...order, ...plan.orderUpdate }, summary: 'Quantidade reservada sem fixar S/N. Nenhum envio, pagamento ou notificação foi criado.' }));
    return { changed: true };
  });
}
