import { captureLoyaltyAfterSalesBasis, reconcileAfterSales, is2027Order, type LoyaltyOrder, type LoyaltyLot } from '../domain/liveLoyalty.js';
import type { AfterSalesCase } from '../domain/afterSales.js';
import { prepareLoyaltyReversal } from './loyaltyWallet.js';
import { FieldValue, type DocumentData, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { ApiError } from './adminAuth.js';
import { getAdminDb } from './firebaseAdmin.js';
import { adminAuditEntry } from './adminAudit.js';
import { inventoryUnitCodeDocumentId } from './inventoryIdentity.js';
import { projectPublicStock } from './stockProjection.js';
import { planAfterSales } from './afterSalesPlan.js';

/** All reads precede writes; order, units, projections, ledger and audit commit together. */
export async function mutateAfterSales(orderRef: DocumentReference, input: DocumentData, actor: { uid: string; email?: string | null }, db: Firestore = getAdminDb(), clock: () => number = Date.now) {
  const orderId = String(input.orderId ?? '').trim().replace(/^#+/, '');
  const operationId = String(input.operationId ?? '');
  if (!/^[a-zA-Z0-9_-]{16,80}$/.test(operationId)) throw new ApiError(400, 'Referência de operação inválida. Atualize a página.');
  const receiptRef = db.collection('after_sales_operations').doc(operationId);
  return db.runTransaction(async (tx) => {
    const receipt = await tx.get(receiptRef);
    if (receipt.exists) {
      if (receipt.data()?.orderPath !== orderRef.path || receipt.data()?.actor !== actor.uid) throw new ApiError(409, 'Referência já utilizada.');
      return { duplicate: true };
    }
    const [orderDoc, caseDocs, inventoryDocs, reservations, products] = await Promise.all([
      tx.get(orderRef),
      tx.get(db.collection('order_after_sales').where('orderId', '==', orderId)),
      tx.get(db.collection('products_inventory')),
      tx.get(db.collection('stock_reservations')),
      tx.get(db.collection('products_public')),
    ]);
    if (!orderDoc.exists) throw new ApiError(404, 'Encomenda não encontrada.');
    const storedId=String(orderDoc.data()?.id??orderRef.id).trim().replace(/^#+/, '');
    if(storedId!==orderId)throw new ApiError(409,'A referência da encomenda não corresponde ao registo.');
    const order = { ...orderDoc.data(), id: orderId } as LoyaltyOrder;
    const timestamp=clock();
    const cases=caseDocs.docs.map(doc=>({...doc.data(),id:doc.id})) as AfterSalesCase[];
    const lots=inventoryDocs.docs.map(doc=>({...doc.data(),id:doc.id})) as LoyaltyLot[];
    const result = planAfterSales({
      order,
      cases,
      lots,
      reservations: reservations.docs.map((doc) => ({ ...doc.data(), id: doc.id })),
      products: products.docs.map((doc) => ({ ...doc.data(), id: Number(doc.id) })),
      input, actor: actor.email || actor.uid, now: new Date(timestamp).toISOString(), operationId,
    });
    // Capture once, before the original unit is recovered or resold. Never reconstruct
    // a missing historical basis from a replacement or current stock.
    if(!cases.length&&input.operation==='create'){
      const basis=captureLoyaltyAfterSalesBasis(order,lots,timestamp);
      if(basis)result.case.loyaltyBasis=basis;
    }
    const nextCases=[...cases.filter(c=>c.id!==result.case.id),result.case];
    const completeHistory=(order.afterSalesCount??0)<=cases.length;
    const financial=completeHistory&&is2027Order(order.date,timestamp)?reconcileAfterSales(order,nextCases):null;
    const reverse = await prepareLoyaltyReversal(db,tx,orderId,timestamp,financial?(financial.full?'afterSales':'undoAfterSales'):false,order.userId);
    if (result.newCode) {
      const index = db.collection('inventory_unit_codes').doc(inventoryUnitCodeDocumentId(result.newCode));
      if ((await tx.get(index)).exists) throw new ApiError(409, 'Este S/N já está registado. Escolha a unidade do stock.');
      tx.create(index, { code: result.newCode, lotId: result.case.replacement!.lotId, publicProductId: result.case.productId });
    }
    reverse();
    for (const lot of result.changedLots) {
      const { id, ...data } = lot;
      tx.set(db.collection('products_inventory').doc(id), data);
    }
    for (const productId of new Set(result.changedLots.map((lot) => Number(lot.publicProductId)))) {
      if (productId <= 0) continue; // Artigos manuais não têm catálogo público.
      const product = products.docs.find((doc) => Number(doc.id) === productId);
      if (!product) throw new ApiError(409, 'O produto já não existe no catálogo.');
      const lots = inventoryDocs.docs.map((doc) => result.changedLots.find((lot) => lot.id === doc.id) ?? { ...doc.data(), id: doc.id });
      lots.push(...result.changedLots.filter((lot) => !inventoryDocs.docs.some((doc) => doc.id === lot.id)));
      tx.update(product.ref, { ...projectPublicStock(productId, product.data(), lots.filter((lot: DocumentData) => Number(lot.publicProductId) === productId), reservations.docs.map((doc) => doc.data())), stockUpdatedAt: FieldValue.serverTimestamp() });
    }
    tx.set(db.collection('order_after_sales').doc(result.case.id), result.case);
    tx.update(orderRef, {
      afterSalesCount: caseDocs.size + (input.operation === 'create' ? 1 : 0),
      afterSalesUnits: result.publicUnits,
      // Orders are customer-readable. Supplier costs, notes and refunds stay private.
      statusHistory: FieldValue.arrayUnion({ status: 'Pós-venda', date: result.case.updatedAt, notes: 'Acompanhamento de ' + result.case.name + ' atualizado.' }),
    });
    tx.create(receiptRef, { orderPath: orderRef.path, actor: actor.uid, caseId: result.case.id, createdAt: result.case.updatedAt });
    tx.create(db.collection('admin_audit_log').doc(), adminAuditEntry({
      action: 'after_sales_' + input.operation, actor, requestId: operationId,
      target: { type: 'Pós-venda', id: result.case.id, label: '#' + result.case.orderId + ' · ' + result.case.name },
      before: caseDocs.docs.find((doc) => doc.id === result.case.id)?.data() ?? null, after: result.case, summary: result.summary,
    }));
    return { caseId: result.case.id };
  });
}
