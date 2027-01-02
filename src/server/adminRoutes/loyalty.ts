import { loyaltyWritesEnabled } from '../loyaltyActivation.js';
import { prepareShippingCostCorrection } from '../orderShippingCost.js';
import { sendPushToUsers } from '../../../services/server/push-delivery.js';
import { prepareSaleSettlement, prepareLoyaltyReversal, hasLoyaltyEligibility } from '../loyaltyWallet.js';
import { rewardProgress } from '../../domain/loyaltyRewards.js';
import { LOYALTY_PROFILE_COLLECTION } from '../../domain/loyaltyProfile.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { DocumentSnapshot, QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { createHash } from 'node:crypto';
import { ApiError, requireAdmin, requirePost } from '../adminAuth.js';
import { getAdminDb } from '../firebaseAdmin.js';
import { assessLoyaltyOrders, assessLoyaltyOrder, publicLoyaltyProgress, is2027Order, LOYALTY_2027_START, type LoyaltyOrder, type LoyaltyLot, type OrderAssessment } from '../../domain/liveLoyalty.js';
import type { AfterSalesCase } from '../../domain/afterSales.js';

const COLLECTION = 'loyalty_verified_orders_v1';
const FREIGHT_COLLECTION = 'loyalty_actual_freight_v1';
const RECEIPT_COLLECTION = 'loyalty_checkout_receipts_v1';
// Accept only a server-recorded sale after the launch boundary. Eligible new
// checkouts, registered preorders and explicitly linked manual orders share this proof.
function hasNewCheckoutProof(order: LoyaltyOrder, doc: DocumentSnapshot | undefined, now: number) {
  const data = doc?.data();
  const created = data?.recordedAt?.toMillis?.();
  return doc?.exists === true && doc.id === order.id && data?.orderId === order.id &&
    hasLoyaltyEligibility(data, order.userId) && Number.isFinite(created) &&
    created >= LOYALTY_2027_START && created <= now;
}
const cleanId = (id: unknown) => String(id ?? '').trim().replace(/^#+/, '');
const orderFrom = (doc: DocumentSnapshot) => ({ ...doc.data(), id: cleanId(doc.data()?.id || doc.id) }) as LoyaltyOrder;
const lotFrom = (doc: DocumentSnapshot) => ({ ...doc.data(), id: doc.id }) as LoyaltyLot;
const caseFrom = (doc: QueryDocumentSnapshot) => ({ ...doc.data(), id: doc.id }) as AfterSalesCase;
const reviewKey = (id: string) => createHash('sha256').update(cleanId(id)).digest('hex');
const fingerprint = (doc: DocumentSnapshot, assessment: OrderAssessment) => createHash('sha256').update(JSON.stringify({
  version: 1, path: doc.ref.path, updateTime: doc.updateTime?.toDate().toISOString(),
  updateNanos: doc.updateTime?.nanoseconds, assessment,
})).digest('hex');

type Freight = { orderId: string; documentId: string; cents: number; recordedAt: string; recordedBy: string };
function actualFreight(doc: DocumentSnapshot, saved?: Freight) {
  return saved && saved.orderId === orderFrom(doc).id && saved.documentId === doc.id &&
    Number.isSafeInteger(saved.cents) && saved.cents >= 0 ? saved.cents : undefined;
}
type Review = { orderId: string; orderDocumentId: string; userId: string; fingerprint: string; lotIds: string[]; confirmedAt: string; confirmedBy: string };

// Review records are separate from customer-editable users/orders. They attest the
// current financial sources, not spendable rewards. No balance is created here.
function buildRows(docs: QueryDocumentSnapshot[], lots: LoyaltyLot[], cases: AfterSalesCase[], reviews: Map<string, Review>, freight: Map<string, Freight>, receipts: Map<string, DocumentSnapshot>, now: number) {
  const costs = new Map<string, number>();
  for (const doc of docs) {
    const id = orderFrom(doc).id;
    const value = actualFreight(doc, freight.get(reviewKey(id)));
    if (value !== undefined) costs.set(id, value);
  }
  const evaluations = assessLoyaltyOrders(docs.map(orderFrom), lots, cases, now, costs);
  return docs.map((doc, index) => {
    let evaluation = evaluations[index];
    if (!evaluation.outsideProgram && evaluation.state !== 'excluded' && !hasNewCheckoutProof(orderFrom(doc), receipts.get(evaluation.id), now)) {
      evaluation = { ...evaluation, state: 'review', reasons: ['Falta comprovativo privado de criação de uma nova encomenda em 2027.', ...evaluation.reasons] };
    }
    const hash = fingerprint(doc, evaluation);
    const previous = reviews.get(reviewKey(evaluation.id));
    const verified = !!previous && evaluation.state === 'eligible' && previous.fingerprint === hash && previous.userId === evaluation.userId;
    return { ...evaluation, documentId: doc.id, fingerprint: hash, verified,
      confirmedAt: verified ? previous.confirmedAt : null, stale: !evaluation.outsideProgram && !!previous && !verified,
      canRecordFreight: !evaluation.outsideProgram && hasNewCheckoutProof(orderFrom(doc), receipts.get(evaluation.id), now) && orderFrom(doc).status === 'Entregue' && orderFrom(doc).shippingInfo?.deliveryMethod !== 'Pickup'
        && !evaluation.reasons.includes('Referência duplicada.') };
  });
}

type Dependencies = { database?: ReturnType<typeof getAdminDb>; authenticateAdmin?: typeof requireAdmin; authenticateCustomer?: (token: string) => Promise<{ uid: string } | null>; now?: () => number };
export default async function handler(request: VercelRequest, response: VercelResponse, dependencies: Dependencies = {}) {
  response.setHeader('Cache-Control', 'private, no-store');
  if (!requirePost(request, response)) return;
  const db = dependencies.database ?? getAdminDb();
  const now = dependencies.now ?? Date.now;
  const action = String(request.body?.action || '');
  if (action === 'my_progress') {
    const token = String(request.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) throw new ApiError(401, 'Inicie sessão para consultar a sua progressão.');
    const identity = await (dependencies.authenticateCustomer ?? (token => getAuth().verifyIdToken(token).catch(() => null)))(token);
    if (!identity) throw new ApiError(401, 'A sessão expirou. Entre novamente.');
    const uid = identity.uid; // Never use a UID supplied in the request body.
    const progress = await db.runTransaction(async tx => {
      if (now() < LOYALTY_2027_START) {
        const profile = await tx.get(db.collection('users').doc(uid));
        return publicLoyaltyProgress([], profile.data()?.tier);
      }
      const [profile, reviews, wallet] = await Promise.all([
        tx.get(db.collection('users').doc(uid)), tx.get(db.collection(COLLECTION).where('userId', '==', uid)), tx.get(db.collection(LOYALTY_PROFILE_COLLECTION).doc(uid)),
      ]);
      const verified: OrderAssessment[] = [];
      for (const saved of reviews.docs) {
        const review = saved.data() as Review;
        if (saved.id !== reviewKey(review.orderId) || !review.orderDocumentId || review.orderDocumentId.includes('/')) continue;
        const [orderDoc, cases, matching, freightDoc, proof] = await Promise.all([
          tx.get(db.collection('orders').doc(review.orderDocumentId)),
          tx.get(db.collection('order_after_sales').where('orderId', 'in', [review.orderId, `#${review.orderId}`])),
          tx.get(db.collection('orders').where('id', 'in', [review.orderId, `#${review.orderId}`])),
          tx.get(db.collection(FREIGHT_COLLECTION).doc(reviewKey(review.orderId))),
          tx.get(db.collection(RECEIPT_COLLECTION).doc(review.orderId)),
        ]);
        if (!orderDoc.exists || !is2027Order(orderFrom(orderDoc).date, now()) || !hasNewCheckoutProof(orderFrom(orderDoc), proof, now()) || orderDoc.data()?.userId !== uid || orderFrom(orderDoc).id !== review.orderId || matching.docs.some(doc => doc.id !== orderDoc.id)) continue;
        const alternativeIds = [review.orderId, `#${review.orderId}`].filter(id => id !== orderDoc.id);
        const alternatives = await Promise.all(alternativeIds.map(id => tx.get(db.collection('orders').doc(id))));
        if (alternatives.some(doc => doc.exists)) continue;
        const lots = await Promise.all(review.lotIds.map(id => tx.get(db.collection('products_inventory').doc(id))));
        if (cases.empty && lots.some(lot => !lot.exists)) continue;
        let assessment: OrderAssessment;
        try { assessment = assessLoyaltyOrder(orderFrom(orderDoc), lots.filter(lot=>lot.exists).map(lotFrom), cases.docs.map(caseFrom), now(), actualFreight(orderDoc, freightDoc.data() as Freight | undefined)); } catch { continue; }
        if (assessment.state === 'eligible' && fingerprint(orderDoc, assessment) === review.fingerprint) verified.push(assessment);
      }
      return wallet.data()?.activeTierConfirmed?rewardProgress(wallet.data()!,now()):publicLoyaltyProgress(verified, profile.data()?.tier);
    }, { readOnly: true });
    return response.status(200).json({ success: true, progress });
  }

  const admin = await (dependencies.authenticateAdmin ?? requireAdmin)(request);
  if (action !== 'list' && action !== 'verify' && action !== 'revoke' && action !== 'record_freight') throw new ApiError(400, 'Operação desconhecida.');
  if (now() < LOYALTY_2027_START && action !== 'list' && action !== 'revoke') throw new ApiError(409, 'O programa só abrange encomendas criadas a partir de 1 de janeiro de 2027.');
  if (action === 'verify' && !loyaltyWritesEnabled()) throw new ApiError(409, 'A atribuição de novas recompensas ainda não está ativa.');
  if (action === 'revoke') {
    const id = cleanId(request.body?.orderId);
    if (!id) throw new ApiError(400, 'Encomenda inválida.');
    await db.runTransaction(async tx=>{const restore=await prepareLoyaltyReversal(db,tx,id,now());restore();tx.delete(db.collection(COLLECTION).doc(reviewKey(id)));});
    return response.status(200).json({ success: true });
  }

  // Reads and write are atomic for approval. Recompute everything on the server;
  // the browser provides only a reference, a displayed fingerprint and confirmation.
  let notification:{uid:string;level:string;previousLevel:string;personal:number;referral:number;referrerUid:string|null;qualification:boolean}|null=null;
  const rows = await db.runTransaction(async tx => {
    notification=null;
    const [orders, lots, cases, reviewed, freightDocs, receiptDocs] = await Promise.all([
      tx.get(db.collection('orders')), tx.get(db.collection('products_inventory')),
      tx.get(db.collection('order_after_sales')), tx.get(db.collection(COLLECTION)), tx.get(db.collection(FREIGHT_COLLECTION)), tx.get(db.collection(RECEIPT_COLLECTION)),
    ]);
    const reviews = new Map(reviewed.docs.map(doc => [doc.id, doc.data() as Review]));
    const freight = new Map(freightDocs.docs.map(doc => [doc.id, doc.data() as Freight]));
    const receipts = new Map(receiptDocs.docs.map(doc => [doc.id, doc]));
    const rebuild = () => buildRows(orders.docs, lots.docs.map(lotFrom), cases.docs.map(caseFrom), reviews, freight, receipts, now());
    const rows = rebuild();
    if (action === 'list') return rows;
    const row = rows.find(row => row.documentId === request.body?.documentId);
    if (action === 'record_freight') {
      if (!row || !row.canRecordFreight || row.fingerprint !== request.body?.fingerprint) throw new ApiError(409, 'Os dados mudaram. Atualize e confira os portes.');
      const cents = request.body?.cents;
      if (!Number.isSafeInteger(cents) || cents < 0 || cents > 1000000 || request.body?.confirmed !== true) throw new ApiError(400, 'Indique o custo comprovado dos portes em cêntimos.');
      const key = reviewKey(row.id);
      const change=await prepareShippingCostCorrection(db,tx,orders.docs.find(doc=>doc.id===row.documentId)!,cents,admin,now());
      change.apply();
      const record: Freight = { orderId: row.id, documentId: row.documentId, cents, recordedAt: new Date(now()).toISOString(), recordedBy: admin.uid };
      freight.set(key, record);
      reviews.delete(key);
      return rebuild();
    }
    if (!row || row.outsideProgram || row.state !== 'eligible' || !row.userId || row.fingerprint !== request.body?.fingerprint) throw new ApiError(409, 'Os dados mudaram ou não estão completos. Atualize e confira a encomenda.');
    if (row.shippingNeedsConfirmation) throw new ApiError(409, 'Registe primeiro o custo real dos portes.');
    if (request.body?.confirmed !== true) throw new ApiError(400, 'Confirme o pagamento, a entrega e os custos reais.');
    const user = await tx.get(db.collection('users').doc(row.userId));
    if (!user.exists || user.data()?.isGuest || user.data()?.isMerged) throw new ApiError(409, 'Não existe uma conta de cliente ativa associada por UID.');
    if (!row.verified) {
      const currentReceipt=receipts.get(row.id)?.data();
      const settlement=await prepareSaleSettlement(db,tx,row,currentReceipt,user.data()?.tier,now());
      if(!settlement.changed)throw new ApiError(409, 'Comprovativo de elegibilidade inválido. Nenhuma recompensa foi atribuída.');
      settlement.apply();
      if(settlement.changed&&settlement.level)notification={uid:row.userId,level:settlement.level,previousLevel:settlement.previousLevel!,personal:settlement.personal!,referral:settlement.referral!,referrerUid:settlement.referrerUid||null,qualification:!!settlement.qualification};
      const review: Review = { orderId: row.id, orderDocumentId: row.documentId, userId: row.userId,
        fingerprint: row.fingerprint, lotIds: row.lotIds, confirmedAt: new Date(now()).toISOString(), confirmedBy: admin.uid };
      tx.set(db.collection(COLLECTION).doc(reviewKey(row.id)), review);
      return rows.map(candidate => candidate === row ? { ...candidate, verified: true, stale: false, confirmedAt: review.confirmedAt } : candidate);
    }
    return rows;
  }, action === 'list' ? { readOnly: true } : undefined);
  // Return fingerprints from committed timestamps, so the next confirmation is not stale.
  if(action==='record_freight')return handler({...request,body:{...request.body,action:'list'}} as VercelRequest,response,dependencies);
  const event=notification as {uid:string;level:string;previousLevel:string;personal:number;referral:number;referrerUid:string|null;qualification:boolean}|null;
  if(event){try{const buyer=await db.collection('users').doc(event.uid).get();const link='https://www.all-shop.net/#allpoints';
    if(event.level!==event.previousLevel)await sendPushToUsers(db,[buyer],{title:'Novo escalão All-Shop',body:'O teu escalão foi atualizado para '+event.level+'.',link,data:{type:'loyalty_level'}});
    if(event.personal>0)await sendPushToUsers(db,[buyer],{title:'Recebeste AllCoins',body:(event.personal/100).toFixed(2).replace('.',',')+' AllCoins na tua carteira.',link,data:{type:'allcoins'}});
    if(event.qualification)await sendPushToUsers(db,[buyer],{title:'Convite confirmado',body:'Recebeste 100 AllPoints pela primeira compra elegível.',link,data:{type:'referral'}});
    if(event.referrerUid&&event.referral>0){const ambassador=await db.collection('users').doc(event.referrerUid).get();await sendPushToUsers(db,[ambassador],{title:'Recompensa de recomendação',body:'Tens novos AllCoins na tua carteira.',link,data:{type:'referral'}});}
  }catch{console.warn('[loyalty] Não foi possível enviar a notificação após confirmação.');}}
  return response.status(200).json({ success: true, rows });
}
