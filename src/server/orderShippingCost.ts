import { createHash } from 'node:crypto';
import type { Firestore, Transaction, DocumentSnapshot } from 'firebase-admin/firestore';
import { ApiError } from './adminAuth.js';
import { adminAuditEntry } from './adminAudit.js';
import { prepareLoyaltyReversal } from './loyaltyWallet.js';

const key = (id: string) => createHash('sha256').update(id).digest('hex');

/** Prepare all reads before any caller writes. Shared by the order pencil and
 * the existing loyalty freight screen, including older administrative clients. */
export async function prepareShippingCostCorrection(db: Firestore, tx: Transaction, doc: DocumentSnapshot, cents: number,
  actor: {uid: string; email?: string | null}, now: number, expectedRevision?: number) {
  if (!Number.isSafeInteger(cents) || cents < 0 || cents > 1000000) throw new ApiError(400, 'Indique um custo válido entre 0 e 10 000 €, com até duas casas decimais.');
  if (!doc.exists) throw new ApiError(404, 'Encomenda não encontrada.');
  const order = doc.data()!, id = String(order.id || doc.id).trim().replace(/^#+/, '');
  if (!id || id.includes('/')) throw new ApiError(409, 'Referência de encomenda inválida.');
  if (order.shippingInfo?.deliveryMethod === 'Pickup' || order.status === 'Levantamento em Loja') throw new ApiError(409, 'Uma encomenda de levantamento não tem custo de transportadora.');
  const revision = Number(order.storeShippingCostRevision ?? 0);
  if(!Number.isSafeInteger(revision)||revision<0)throw new ApiError(409,'O registo dos portes necessita de revisão administrativa.');
  const freightRef = db.collection('loyalty_actual_freight_v1').doc(key(id));
  const reviewRef = db.collection('loyalty_verified_orders_v1').doc(key(id));
  const [freight, review, settlement] = await Promise.all([tx.get(freightRef), tx.get(reviewRef), tx.get(db.collection('loyalty_sale_rewards_v1').doc(id))]);
  const previous = Number(order.storeShippingCost ?? 5.4);
  const same = Math.round(previous * 100) === cents && freight.data()?.cents === cents && freight.data()?.documentId === doc.id && freight.data()?.orderId === id;
  if (same) return {changed:false,revision,requiresReview:settlement.data()?.active===false&&!review.exists,apply:()=>{}};
  if (expectedRevision !== undefined && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || expectedRevision !== revision)) throw new ApiError(409, 'O custo dos portes foi alterado noutra sessão. Atualize os dados antes de guardar.');
  const reverse = await prepareLoyaltyReversal(db, tx, id, now);
  const requiresReview = review.exists || settlement.data()?.active === true;
  const nextRevision = revision + 1, cost = cents / 100;
  return { changed:true,revision:nextRevision,requiresReview,apply:()=>{
    reverse();
    tx.set(doc.ref, {storeShippingCost:cost,storeShippingCostRevision:nextRevision,storeShippingCostUpdatedAt:new Date(now).toISOString()}, {merge:true});
    tx.set(freightRef, {orderId:id,documentId:doc.id,cents,recordedAt:new Date(now).toISOString(),recordedBy:actor.uid});
    if (review.exists) tx.delete(reviewRef);
    tx.set(db.collection('admin_audit_log').doc('shipping-'+key(doc.ref.path+'\0'+nextRevision)), adminAuditEntry({
      action:'update_store_shipping_cost',actor,target:{type:'Encomenda',id},
      before:{storeShippingCost:previous,storeShippingCostRevision:revision},after:{storeShippingCost:cost,storeShippingCostRevision:nextRevision},
      summary:'Custo real da transportadora corrigido. Valor cobrado ao cliente mantido.',
      details:{requiresLoyaltyReview:requiresReview,previousLoyaltyReview:review.data() ?? null},
    }));
  }};
}
