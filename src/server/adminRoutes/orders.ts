import { STORE_ADDRESS } from '../../../storeAddress.js';
import { prepareShippingCostCorrection } from '../orderShippingCost.js';
import { prepareLoyaltyReversal, prepareRegisteredSaleProof } from '../loyaltyWallet.js';
import { loyaltyMultiplier, greaterTier } from '../../domain/loyaltyRewards.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, type DocumentData, type DocumentReference, type QueryDocumentSnapshot, type Transaction } from 'firebase-admin/firestore';
import { sendPushToUsers } from '../../../services/server/push-delivery.js';
import { notifyAdminsOfNewOrder } from '../../../services/server/admin-push.js';
import { ApiError, handleApiError, requireAdmin, requirePost } from '../adminAuth.js';
import { getAdminDb } from '../firebaseAdmin.js';
import { projectPublicStock, type LotData, type ReservationData } from '../stockProjection.js';
import { applyPartialCancellation, calculateCancellationRefund, validateCancellationItems } from '../orderCancellation.js';
import { activeReservedQuantity, allocateSale, normalizeVariant, toMillis } from '../checkoutCore.js';
import { applyFulfillmentToPackages, FulfillmentError, fulfillmentItemsFromPackages, fulfillmentUnitSerial, isOrderFulfillmentComplete, planStoredOrderFulfillment, prepareLotsForFulfillmentSerialCorrection, type FulfillmentLot, type FulfillmentPackage } from '../orderFulfillment.js';
import { amendmentBlocksDispatch, settledAmendmentPayment } from '../../domain/orderAmendment.js';
import { cancelledOrderDeletionIssue } from '../cancelledOrderDeletion.js';
import { adminAuditEntry, adminRequestId } from '../adminAudit.js';
import { notifyTelegramOfFulfilledPreorder } from '../../../services/server/preorder-telegram.js';
import { confirmedOrderColorUpdate } from '../../domain/filamentColor.js';
import { fixedFilamentColor, notifyTelegramOfRecordedOrder } from '../../../services/server/order-telegram.js';
import { mutateAfterSales } from '../afterSales.js';
import { applyQuantityRelease, orderQuantityHolds, ownsOrderHold, prepareQuantityRelease, QUANTITY_RESERVATION_MODE } from '../orderQuantityReservations.js';
import { allocateReservationSummaries, syncInventoryReservedSummary, toReservationRecord } from '../../../services/server/stock-utils.js';
import { releasePendingSerials } from '../releasePendingSerials.js';

const STATUSES = new Set(['Pendente', 'Processamento', 'Pago', 'Enviado', 'Entregue', 'Cancelado', 'Reclamação', 'Devolvido', 'Levantamento em Loja']);
const text = (value: unknown, max = 1200) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const normalize = (value: unknown) => text(value).toLowerCase();
const cleanOrderId = (value: unknown) => text(value, 100).replace(/^#+/, '');
const preorderReservationId = (orderId: string) => `preorder_${orderId}`;
const preorderLines = (preorder: DocumentData) => {
  const source = Array.isArray(preorder.lines) && preorder.lines.length
    ? preorder.lines
    : [{ productId: preorder.productId, variantName: preorder.variantName, quantity: preorder.quantity }];
  return source.map((line: DocumentData) => ({
    productId: Number(line?.productId),
    variantName: text(line?.variantName, 120),
    quantity: Math.max(0, Math.floor(Number(line?.quantity ?? 0))),
  })).filter((line: { productId: number; quantity: number }) => Number.isInteger(line.productId) && line.productId > 0 && line.quantity > 0);
};
const releasePreorderCapacity = (config: DocumentData, preorder: DocumentData) => {
  const held = preorder.capacityHeld === true ? Math.max(0, Number(preorder.quantity ?? 0)) : 0;
  const reservedByVariant = config.reservedByVariant && typeof config.reservedByVariant === 'object' && !Array.isArray(config.reservedByVariant)
    ? Object.fromEntries(Object.entries(config.reservedByVariant as Record<string, unknown>).map(([key, value]) => [key, Math.max(0, Number(value) || 0)]))
    : {} as Record<string, number>;
  const variantKey = normalizeVariant(preorder.variantName);
  if (variantKey && Object.prototype.hasOwnProperty.call(reservedByVariant, variantKey)) {
    const remaining = Math.max(0, Number(reservedByVariant[variantKey] ?? 0) - held);
    if (remaining) reservedByVariant[variantKey] = remaining;
    else delete reservedByVariant[variantKey];
  }
  return {
    ...config,
    reservedQuantity: Math.max(0, Number(config.reservedQuantity ?? 0) - held),
    ...(Object.keys(reservedByVariant).length || config.reservedByVariant ? { reservedByVariant } : {}),
  };
};

const inventoryUnits = (value: unknown, lotId: string): DocumentData[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((unit) => !unit || typeof unit !== 'object' || Array.isArray(unit))) {
    throw new ApiError(409, `O lote ${lotId} contém unidades inválidas. Corrija o inventário antes de continuar.`);
  }
  return value as DocumentData[];
};

async function resolveExistingOrderRef(database: ReturnType<typeof getAdminDb>, orderId: string) {
  const canonicalOrderRef = database.collection('orders').doc(orderId);
  const legacyOrderRef = database.collection('orders').doc(`#${orderId}`);
  const [canonicalOrderSnapshot, legacyOrderSnapshot] = await Promise.all([
    canonicalOrderRef.get(),
    legacyOrderRef.get(),
  ]);
  if (canonicalOrderSnapshot.exists && legacyOrderSnapshot.exists) {
    throw new ApiError(409, 'Existem duas encomendas com esta referência. Corrija o duplicado antes de continuar.');
  }
  if (canonicalOrderSnapshot.exists) return canonicalOrderRef;
  if (legacyOrderSnapshot.exists) return legacyOrderRef;
  const matchingLegacyOrders = await database.collection('orders').where('id', 'in', [orderId, `#${orderId}`]).limit(2).get();
  if (matchingLegacyOrders.size > 1) throw new ApiError(409, 'Existem duas encomendas com esta referência. Corrija o duplicado antes de continuar.');
  if (!matchingLegacyOrders.empty) return matchingLegacyOrders.docs[0].ref;
  throw new ApiError(404, 'Encomenda não encontrada.');
}

async function notifyFulfillment(database: ReturnType<typeof getAdminDb>, order: DocumentData) {
  if (!order?.userId) return { sentCount: 0, failureCount: 0 };
  const userSnapshot = await database.collection('users').doc(String(order.userId)).get();
  if (!userSnapshot.exists) return { sentCount: 0, failureCount: 0 };
  const pickup = order.shippingInfo?.deliveryMethod === 'Pickup';
  return sendPushToUsers(database, [userSnapshot], {
      title: pickup ? 'Encomenda pronta para levantamento' : 'Encomenda enviada',
      body: pickup ? `A encomenda #${order.id} foi preparada e está pronta.` : `A encomenda #${order.id} já foi expedida.${order.trackingNumber ? ` Rastreio: ${order.trackingNumber}` : ''}`,
      link: `https://www.all-shop.net/#order/${order.id}`, data: { type: order.preorder?'preorder_fulfilled':'order_fulfilled', orderId: String(order.id) },
  });
}

type RecoveryItemInput = {
  productId?: number;
  isCustom?: boolean;
  name?: string;
  quantity: number;
  variantName: string;
  overridePrice: number;
  unitCost?: number;
};

type RestockContext = {
  productId: number;
  productRef: DocumentReference;
  product: DocumentData;
  lots: Array<QueryDocumentSnapshot & { data(): LotData }>;
  reservations: ReservationData[];
  restoreByLot: Map<string, number>;
  orderId: string;
};

const sourceOrderItems = (order: DocumentData): DocumentData[] => {
  const packages = Array.isArray(order.packages) ? order.packages.filter((pkg: unknown) => pkg && typeof pkg === 'object') : [];
  if (packages.length) {
    return packages.flatMap((pkg: DocumentData) => Array.isArray(pkg.items)
      ? pkg.items.filter((item: unknown) => item && typeof item === 'object')
      : []);
  }
  return Array.isArray(order.items) ? order.items.filter((item: unknown) => item && typeof item === 'object') : [];
};

const cleanItems = (order: DocumentData) => sourceOrderItems(order)
  .filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
  .map((item) => ({ productId: Number(item.productId), quantity: Math.max(0, Number(item.quantity ?? 0)), variant: text(item.selectedVariant, 120) }))
  .filter((item) => Number.isInteger(item.productId) && item.productId > 0 && item.quantity > 0);

type ManualConfirmationContext = {
  productId: number;
  productRef: DocumentReference;
  product: DocumentData;
  lots: LotData[];
  batchSnapshots: Array<{ id: string; ref: DocumentReference; data: () => DocumentData }>;
  reservations: ReservationData[];
  holds: ReservationData[];
};

/**
 * Turns an explicit admin confirmation of a message-stage order into the same
 * quantity reservation used by the normal customer confirmation flow. No unit
 * or serial number is selected here; that still happens during preparation.
 */
async function prepareManualConfirmation(transaction: Transaction, database: ReturnType<typeof getAdminDb>, orderId: string, order: DocumentData): Promise<ManualConfirmationContext[]> {
  if(order.hasNewLoyaltyTerms||order.allCoinsUsedCents)throw new ApiError(409,'O cliente tem de confirmar esta encomenda no carrinho para validar os AllCoins ou a recomendação.');
  if(order.couponCode)throw new ApiError(409,'O cliente tem de confirmar esta encomenda pelo carrinho para validar e registar a utilização do cupão.');
  const grouped = new Map<string, { productId: number; quantity: number; variant: string }>();
  for (const item of cleanItems(order)) {
    const key = `${item.productId}:${normalizeVariant(item.variant)}`;
    const current = grouped.get(key);
    grouped.set(key, { productId: item.productId, quantity: (current?.quantity ?? 0) + item.quantity, variant: item.variant });
  }
  if (!grouped.size) return [];

  const productIds = [...new Set([...grouped.values()].map((item) => item.productId))];
  const contexts = await Promise.all(productIds.map(async (productId) => {
    const productRef = database.collection('products_public').doc(String(productId));
    const [productSnapshot, lotsSnapshot, reservationsSnapshot] = await Promise.all([
      transaction.get(productRef),
      transaction.get(database.collection('products_inventory').where('publicProductId', '==', productId)),
      transaction.get(database.collection('stock_reservations').where('productId', '==', productId)),
    ]);
    if (!productSnapshot.exists || lotsSnapshot.empty) throw new ApiError(409, `O produto ${productId} não tem inventário disponível.`);
    return {
      productId,
      productRef,
      product: productSnapshot.data() ?? {},
      lots: lotsSnapshot.docs.map((document) => ({ id: document.id, ...document.data(), ...(document.data().units !== undefined ? { units: inventoryUnits(document.data().units, document.id) } : {}) } as LotData)),
      batchSnapshots: lotsSnapshot.docs.map((document) => ({ id: document.id, ref: document.ref, data: () => document.data() })),
      reservations: reservationsSnapshot.docs.map((document) => ({ id: document.id, ...document.data() } as ReservationData)).filter((item) => toMillis(item.expiresAt) > Date.now()),
    };
  }));

  // Work on a copy so two variants that share a generic lot cannot reserve the
  // same physical quantity during this single confirmation.
  const workingLots = new Map<number, LotData[]>(contexts.map((context) => [context.productId, context.lots.map((lot) => ({ ...lot, ...(lot.units ? { units: lot.units.map((unit) => ({ ...unit })) } : {}) }))]));
  for (const item of grouped.values()) {
    const context = contexts.find((candidate) => candidate.productId === item.productId)!;
    const activeOtherReservations = context.reservations.filter((reservation) => !ownsOrderHold(reservation, orderId));
    const requestedVariant = normalizeVariant(item.variant);
    const reservedByOthers = activeOtherReservations
      .filter((reservation) => Number(reservation.productId) === item.productId && (normalizeVariant(reservation.variantKey ?? reservation.variantName) === requestedVariant || (!normalizeVariant(reservation.variantKey ?? reservation.variantName) && Boolean(requestedVariant))))
      .reduce((sum, reservation) => sum + Math.max(0, Number(reservation.quantity ?? 0)), 0);
    let allocation;
    try {
      allocation = allocateSale(workingLots.get(item.productId) ?? [], item.productId, item.variant, item.quantity, reservedByOthers);
    } catch {
      throw new ApiError(409, `Não existe stock livre suficiente para “${String(context.product.name ?? 'este produto')}”.`);
    }
    for (const entry of allocation) {
      const lot = (workingLots.get(item.productId) ?? []).find((candidate) => candidate.id === entry.lot.id);
      if (lot) lot.quantitySold = Number(lot.quantitySold ?? 0) + entry.sold;
    }
  }

  const holds = orderQuantityHolds(orderId, cleanItems(order).map((item) => ({ productId: item.productId, quantity: item.quantity, selectedVariant: item.variant })));
  return contexts.map((context) => ({
    ...context,
    holds: holds.filter((hold) => hold.productId === context.productId),
  }));
}

async function prepareRestock(transaction: Transaction, orderId: string, order: DocumentData, selectedItems = cleanItems(order)): Promise<RestockContext[]> {
  if (order.stockDeducted !== true) return [];
  const database = getAdminDb();
  const grouped = new Map<string, { productId: number; quantity: number; variant: string }>();
  for (const item of selectedItems) {
    const key = `${item.productId}:${normalize(item.variant)}`;
    const current = grouped.get(key);
    grouped.set(key, { ...item, quantity: item.quantity + (current?.quantity ?? 0) });
  }

  const byProduct = new Map<number, Array<{ productId: number; quantity: number; variant: string }>>();
  for (const item of grouped.values()) {
    const items = byProduct.get(item.productId) ?? [];
    items.push(item);
    byProduct.set(item.productId, items);
  }

  return Promise.all([...byProduct.entries()].map(async ([productId, items]) => {
    const productRef = database.collection('products_public').doc(String(productId));
    const [productSnapshot, lotsSnapshot, reservationsSnapshot] = await Promise.all([
      transaction.get(productRef),
      transaction.get(database.collection('products_inventory').where('publicProductId', '==', productId)),
      transaction.get(database.collection('stock_reservations').where('productId', '==', productId)),
    ]);
    if (!productSnapshot.exists) throw new ApiError(409, `O produto ${productId} já não existe no catálogo.`);
    const productLots = lotsSnapshot.docs;
    for (const lot of productLots) inventoryUnits(lot.data().units, lot.id);
    const restoreByLot = new Map<string, number>();
    for (const item of items) {
      const generic = productLots.filter((lot) => !normalize(lot.data().variant));
      const variantKey = normalize(item.variant);
      const exact = productLots.filter((lot) => normalize(lot.data().variant) === variantKey);
      const matching = !variantKey ? (generic.length ? generic : productLots) : (exact.length ? exact : generic);
      let remaining = item.quantity;
      for (const lot of matching) {
        if (remaining <= 0) break;
        const data = lot.data();
        const soldForOrder = inventoryUnits(data.units, lot.id).filter((unit) => unit.status === 'SOLD' && cleanOrderId(unit.soldToOrder) === orderId).length;
        const alreadyPlanned = restoreByLot.get(lot.id) ?? 0;
        const restorable = Math.max(0, (soldForOrder || Math.max(0, Number(data.quantitySold ?? 0))) - alreadyPlanned);
        const quantity = Math.min(remaining, restorable);
        if (quantity > 0) { restoreByLot.set(lot.id, alreadyPlanned + quantity); remaining -= quantity; }
      }
      if (remaining > 0) throw new ApiError(409, 'Não foi possível repor o stock com segurança. Verifique os lotes antes de cancelar.');
    }
    return { productId, productRef, product: productSnapshot.data() ?? {}, lots: lotsSnapshot.docs as RestockContext['lots'], reservations: reservationsSnapshot.docs.map((document) => document.data() as ReservationData), restoreByLot, orderId };
  }));
}

function applyRestock(transaction: Transaction, contexts: RestockContext[]) {
  const now = new Date().toISOString();
  for (const context of contexts) {
    const projectedLots: LotData[] = context.lots.map((lot) => {
      const data = lot.data();
      const restore = context.restoreByLot.get(lot.id) ?? 0;
      if (!restore) return { id: lot.id, ...data };
      let unitsLeft = restore;
      const units = inventoryUnits(data.units, lot.id).map((unit) => {
        if (unitsLeft > 0 && unit?.status === 'SOLD' && cleanOrderId(unit?.soldToOrder) === context.orderId) {
          unitsLeft -= 1;
          const { soldAt: _soldAt, soldToOrder: _soldToOrder, soldToCustomerName: _name, soldToCustomerEmail: _email, ...rest } = unit;
          return { ...rest, status: 'AVAILABLE', returnedAt: now };
        }
        return unit;
      });
      const update = { quantitySold: Math.max(0, Number(data.quantitySold ?? 0) - restore), units };
      transaction.update(lot.ref, update);
      return { id: lot.id, ...data, ...update };
    });
    transaction.update(context.productRef, { ...projectPublicStock(context.productId, context.product, projectedLots, context.reservations), stockUpdatedAt: FieldValue.serverTimestamp() });
  }
}

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (!requirePost(request, response)) return;
  try {
    const admin = await requireAdmin(request);
    const database = getAdminDb();
    const action = text(request.body?.action, 40);
    const requestId = adminRequestId(request.headers);
    if (action === 'after_sales_list') {
      const snapshot = await database.collection('order_after_sales').get();
      response.setHeader('Cache-Control', 'no-store');
      return response.status(200).json({ success: true, cases: snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id })) });
    }
    const orderId = cleanOrderId(request.body?.orderId);
    if (!orderId) throw new ApiError(400, 'A encomenda não foi indicada.');
    if (action === 'update_store_shipping_cost') {
      if (!Number.isSafeInteger(request.body?.expectedRevision) || request.body.expectedRevision < 0) throw new ApiError(400, 'Atualize os dados da encomenda antes de corrigir os portes.');
      const ref = await resolveExistingOrderRef(database, orderId);
      const result = await database.runTransaction(async tx => {
        const change = await prepareShippingCostCorrection(database, tx, await tx.get(ref), request.body.cents, admin, Date.now(), request.body.expectedRevision);
        change.apply();
        return {changed:change.changed,revision:change.revision,requiresReview:change.requiresReview};
      });
      response.setHeader('Cache-Control', 'no-store');
      return response.status(200).json({success:true,...result});
    }
    if (action === 'release_pending_serials') {
      const result = await releasePendingSerials(database, await resolveExistingOrderRef(database, orderId), orderId, admin);
      return response.status(200).json({ success: true, ...result });
    }
    if (action === 'after_sales') {
      const result = await mutateAfterSales(await resolveExistingOrderRef(database, orderId), { ...request.body, orderId }, admin);
      return response.status(200).json({ success: true, ...result });
    }
    if (!['set_status', 'update_tracking', 'review_request', 'recover_telegram_order', 'create_manual_order', 'fulfill_order', 'correct_fulfillment_serials', 'link_customer_account', 'confirm_preorder_deposit', 'confirm_preorder_balance', 'cancel_preorder', 'delete_cancelled_order', 'confirm_fixed_color'].includes(action)) throw new ApiError(400, 'Ação de encomenda inválida.');
    const creatingOrder = action === 'recover_telegram_order' || action === 'create_manual_order';

    // Uma compra feita como convidado pode ter um e-mail de entrega diferente
    // do e-mail de login. Neste caso só um administrador pode confirmar a
    // ligação; nunca tentamos adivinhar ou substituir uma conta existente.
    let accountToLink: { uid: string; email: string; name: string } | null = null;
    if (action === 'link_customer_account' || (action === 'create_manual_order' && request.body?.associateAccount === true)) {
      const accountEmail = normalize(action==='create_manual_order' ? request.body?.email : request.body?.accountEmail);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(accountEmail)) {
        throw new ApiError(400, 'Indique o e-mail usado pelo cliente para iniciar sessão.');
      }
      try {
        const account = await getAuth(getApp()).getUserByEmail(accountEmail);
        const verifiedEmail = normalize(account.email);
        if (!verifiedEmail) throw new ApiError(404, 'A conta indicada não tem um e-mail válido.');
        accountToLink = { uid: account.uid, email: verifiedEmail, name: text(account.displayName, 120) };
      } catch (error: any) {
        if (error instanceof ApiError) throw error;
        if (String(error?.code || '') === 'auth/user-not-found') {
          throw new ApiError(404, 'Não existe nenhuma conta criada com este e-mail.');
        }
        throw error;
      }
    }

    // Procurar formatos antigos do ID fora da transação evita que cada alteração
    // simples fique desnecessariamente dependente de dois documentos e uma query.
    // A transação continua a reler o documento escolhido antes de o alterar.
    const existingOrderRef = creatingOrder
      ? null
      : await resolveExistingOrderRef(database, orderId);

    const transactionResult = await database.runTransaction(async (transaction) => {
      const canonicalOrderRef = database.collection('orders').doc(orderId);
      const legacyOrderRef = database.collection('orders').doc(`#${orderId}`);
      let orderRef = existingOrderRef ?? canonicalOrderRef;
      let orderSnapshot;
      if (creatingOrder) {
        const [canonicalOrderSnapshot, legacyOrderSnapshot] = await Promise.all([
          transaction.get(canonicalOrderRef),
          transaction.get(legacyOrderRef),
        ]);
        if (canonicalOrderSnapshot.exists && legacyOrderSnapshot.exists) {
          throw new ApiError(409, 'Existem duas encomendas com esta referência. Corrija o duplicado antes de continuar.');
        }
        orderRef = canonicalOrderSnapshot.exists
          ? canonicalOrderRef
          : legacyOrderSnapshot.exists
            ? legacyOrderRef
            : canonicalOrderRef;
        orderSnapshot = canonicalOrderSnapshot.exists ? canonicalOrderSnapshot : legacyOrderSnapshot;
        if (!orderSnapshot.exists) {
          const matchingLegacyOrders = await transaction.get(database.collection('orders').where('id', 'in', [orderId, `#${orderId}`]).limit(2));
          if (matchingLegacyOrders.size > 1) throw new ApiError(409, 'Existem duas encomendas com esta referência. Corrija o duplicado antes de continuar.');
          if (!matchingLegacyOrders.empty) {
            orderSnapshot = matchingLegacyOrders.docs[0];
            orderRef = matchingLegacyOrders.docs[0].ref;
          }
        }
      } else {
        orderSnapshot = await transaction.get(orderRef);
      }
      const withDocument = (order: DocumentData, changed = true, firstConfirmation = false, manualConfirmation = false) => ({ order, documentId: orderRef.id, changed, firstConfirmation, manualConfirmation });
      const now = new Date().toISOString();

      if (creatingOrder) {
        if (orderSnapshot.exists) {
          const existing = orderSnapshot.data() ?? {};
          if ((action === 'recover_telegram_order' && existing.recoveredFromTelegram === true) || (action === 'create_manual_order' && existing.createdManually === true)) return withDocument({ ...existing, id: orderId }, false);
          throw new ApiError(409, 'Esta encomenda já existe na base de dados. Atualize a dashboard.');
        }
        if (!/^AS-\d{6,16}$/.test(orderId)) throw new ApiError(400, 'A referência do pedido é inválida.');
        const rawItems: unknown[] = Array.isArray(request.body?.items) ? request.body.items : [];
        if (!rawItems.length || rawItems.length > 20) throw new ApiError(400, 'Indique pelo menos um artigo.');
        const customerName = text(request.body?.name, 140); const phone = text(request.body?.phone, 50); const email = text(request.body?.email, 180).toLowerCase();
        if (!customerName || !phone) throw new ApiError(400, 'Nome e telemóvel são obrigatórios.');
        const manualSource = action === 'create_manual_order';
        const linkedUid=manualSource&&accountToLink?accountToLink.uid:null;
        if(linkedUid){
          const profile=await transaction.get(database.collection('users').doc(linkedUid));
          if(!profile.exists||profile.data()?.isGuest||profile.data()?.isMerged)throw new ApiError(409,'A conta ainda não está disponível. Confirme o cliente antes de criar a encomenda.');
        }
        const recordLoyaltyProof=await prepareRegisteredSaleProof(database,transaction,linkedUid,orderId,Date.parse(now),'manual');


        // Firestore exige que todas as leituras da transação aconteçam antes da primeira escrita.
        // O fluxo anterior lia/escrevia produto a produto; pedidos com 2+ artigos falhavam no segundo artigo.
        const parsedItems: RecoveryItemInput[] = rawItems.map((raw) => {
          const item = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
          const isCustom = manualSource && item.isCustom === true;
          const productId = Number(item.productId);
          const quantity = Math.trunc(Number(item.quantity));
          const variantName = text(item.variantName, 120);
          const overridePrice = Number(item.price);
          if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20 || !Number.isFinite(overridePrice) || overridePrice < 0) throw new ApiError(400, 'Existe um artigo inválido.');
          if (isCustom) {
            const name = text(item.name, 180);
            const unitCost = Number(item.unitCost);
            if (!name || !Number.isFinite(unitCost) || unitCost < 0) throw new ApiError(400, 'Indique o custo de compra do artigo por pedido.');
            return { isCustom: true, name, quantity, variantName, overridePrice, unitCost: Math.round(unitCost * 100) / 100 };
          }
          if (!Number.isInteger(productId) || productId <= 0) throw new ApiError(400, 'Existe um artigo inválido.');
          return { productId, quantity, variantName, overridePrice };
        });

        const uniqueProductIds = [...new Set(parsedItems.flatMap((item) => item.isCustom || !item.productId ? [] : [item.productId]))];
        const productContexts = new Map<number, { productRef: DocumentReference; product: DocumentData; lots: LotData[]; reservations: ReservationData[] }>();

        await Promise.all(uniqueProductIds.map(async (productId) => {
          const productRef = database.collection('products_public').doc(String(productId));
          const [productSnapshot, inventorySnapshot, reservationsSnapshot] = await Promise.all([
            transaction.get(productRef),
            transaction.get(database.collection('products_inventory').where('publicProductId', '==', productId)),
            transaction.get(database.collection('stock_reservations').where('productId', '==', productId)),
          ]);
          if (!productSnapshot.exists || inventorySnapshot.empty) throw new ApiError(409, `O produto ${productId} não tem stock configurado.`);
          productContexts.set(productId, {
            productRef,
            product: productSnapshot.data() ?? {},
            lots: inventorySnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as LotData)),
            reservations: reservationsSnapshot.docs
              .map((doc) => ({ id: doc.id, ...doc.data() } as ReservationData))
              .filter((item) => toMillis(item.expiresAt) > Date.now()),
          });
        }));

        const allowWithoutStock = request.body?.allowWithoutStock === true;
        const canonicalItems: DocumentData[] = parsedItems.map((item) => {
          if (item.isCustom) return {
            isCustom: true,
            name: item.name,
            quantity: item.quantity,
            price: Math.round(item.overridePrice * 100) / 100,
            unitCost: Math.round(Math.max(0, Number(item.unitCost ?? 0)) * 100) / 100,
            selectedVariant: item.variantName,
            unitIds: [],
            serialNumbers: [],
          };
          const productId = item.productId;
          if (!productId) throw new ApiError(409, 'O artigo não tem produto associado.');
          const context = productContexts.get(productId);
          if (!context) throw new ApiError(409, `O produto ${productId} não pôde ser carregado.`);
          const { product } = context;
          const variant = Array.isArray(product.variants) ? product.variants.find((entry: DocumentData) => normalizeVariant(entry?.name) === normalizeVariant(item.variantName)) : null;
          if (item.variantName && !variant) throw new ApiError(409, `A variante “${item.variantName}” já não existe em ${String(product.name ?? 'produto')}.`);
          const price = Number.isFinite(item.overridePrice) && item.overridePrice >= 0 ? item.overridePrice : Number(variant?.price ?? product.price ?? 0);
          const fixedColor = !item.variantName ? fixedFilamentColor(product) : '';
          return { productId, ...(fixedColor ? { color: fixedColor } : {}), name: String(product.name ?? 'Produto'), quantity: item.quantity, price: Math.round(price * 100) / 100, selectedVariant: item.variantName, image: String(variant?.image ?? product.image ?? ''), unitIds: [], serialNumbers: [] };
        });
        const touchedProducts = new Set<number>();
        const stockDeducted = false;
        let quantityReserved = true;
        let stockReconciliationRequired = false;

        // Trabalhamos numa cópia dos lotes. Assim, se qualquer artigo não tiver stock livre,
        // podemos recuperar a encomenda inteira sem alterar parcialmente o inventário.
        const workingLots = new Map<number, LotData[]>();
        for (const [productId, context] of productContexts) {
          workingLots.set(productId, context.lots.map((lot) => ({
            ...lot,
            ...(lot.units !== undefined ? { units: inventoryUnits(lot.units, String(lot.id ?? 'sem ID')).map((unit) => ({ ...unit })) } : {}),
          })));
        }

        for (let index = 0; index < parsedItems.length; index += 1) {
          const item = parsedItems[index];
          if (item.isCustom) continue;
          const productId = item.productId;
          if (!productId) throw new ApiError(409, 'O artigo não tem produto associado.');
          const context = productContexts.get(productId)!;
          const { product, reservations } = context;
          const lots = workingLots.get(productId) ?? [];
          const reserved = activeReservedQuantity(reservations, productId, item.variantName);
          try {
            const allocation = allocateSale(lots, productId, item.variantName, item.quantity, reserved);
            for (const { lot, sold } of allocation) {
              lot.quantitySold = Number(lot.quantitySold ?? 0) + sold;
            }
            touchedProducts.add(productId);
          } catch {
            if (!allowWithoutStock) throw new ApiError(409, `Não existe stock livre suficiente para “${String(product.name ?? 'produto')}”.`);
            quantityReserved = false;
            stockReconciliationRequired = true;
            break;
          }
        }

        if (!quantityReserved) {
          // Nunca fazemos abatimentos parciais numa recuperação histórica.
          // Se um artigo falhar, nenhum lote é alterado e a encomenda fica marcada para acerto de stock.
          touchedProducts.clear();
          for (const item of canonicalItems) {
            item.unitIds = [];
            item.serialNumbers = [];
          }
        } else {
          for (const productId of touchedProducts) {
            const context = productContexts.get(productId)!;
            const holds = orderQuantityHolds(orderId, canonicalItems).filter(h => h.productId === productId);
            for (const hold of holds) transaction.set(database.collection('stock_reservations').doc(hold.id), { ...hold, createdAt: FieldValue.serverTimestamp() });
            const reservations = [...context.reservations, ...holds];
            const snapshots = context.lots.map(lot => ({ id: lot.id, ref: database.collection('products_inventory').doc(String(lot.id)), data: () => lot }));
            const records = reservations.map(r => toReservationRecord({ id: r.id, data: () => r } as any)).filter((r): r is NonNullable<typeof r> => !!r);
            syncInventoryReservedSummary(transaction, snapshots as any, records);
            transaction.update(context.productRef, {
              ...projectPublicStock(productId, context.product, context.lots, reservations),
              stockUpdatedAt: FieldValue.serverTimestamp(),
            });
          }
        }

        const itemSubtotal = canonicalItems.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
        const deliveryMethod = request.body?.deliveryMethod === 'Shipping' ? 'Shipping' : 'Pickup';
        const customerShippingCost = deliveryMethod === 'Shipping' ? Math.max(0, Number(request.body?.shippingCost ?? 0)) : 0;
        const storeShippingCost = deliveryMethod === 'Shipping' ? Math.max(0, Number(request.body?.storeShippingCost ?? 5.4)) : 0;
        const requestedStatus = text(request.body?.status, 30);
        const initialStatus = action === 'create_manual_order' && ['Pendente', 'Processamento', 'Pago'].includes(requestedStatus) ? requestedStatus : 'Pendente';
        // Nas encomendas criadas aqui o total é sempre calculado no servidor.
        // Isto mantém subtotal, desconto, portes e total coerentes no histórico,
        // mesmo se a página estiver desatualizada ou alguém alterar o pedido no navegador.
        const requestedDiscount = Number(request.body?.discountValue ?? 0);
        if (manualSource && (!Number.isFinite(requestedDiscount) || requestedDiscount < 0 || requestedDiscount > itemSubtotal)) {
          throw new ApiError(400, 'O desconto da encomenda não é válido.');
        }
        const discountValue = manualSource ? Math.min(itemSubtotal, Math.max(0, requestedDiscount)) : 0;
        const total = manualSource
          ? Math.max(0, itemSubtotal - discountValue + customerShippingCost)
          : Math.max(0, Number(request.body?.total ?? itemSubtotal + customerShippingCost));
        const shippingAddress = deliveryMethod === 'Pickup'
          ? { street: 'Levantamento na Loja (All-Shop)', doorNumber: '-', zip: STORE_ADDRESS.zip, city: STORE_ADDRESS.city }
          : { street: text(request.body?.street, 180), doorNumber: text(request.body?.doorNumber, 60), zip: text(request.body?.zip, 30), city: text(request.body?.city, 100) };
        if (deliveryMethod === 'Shipping' && (!shippingAddress.street || !shippingAddress.zip || !shippingAddress.city)) throw new ApiError(400, 'Preencha a morada, código postal e localidade do envio.');
        const order: DocumentData = {
          date: now, status: initialStatus, total: Math.round(total * 100) / 100, subtotal: Math.round(itemSubtotal * 100) / 100, discountValue: Math.round(discountValue * 100) / 100, shippingCost: Math.round(customerShippingCost * 100) / 100, storeShippingCost: Math.round(storeShippingCost * 100) / 100, stockDeducted, stockReconciliationRequired,
          ...(quantityReserved ? { stockReservationMode: QUANTITY_RESERVATION_MODE } : {}),
          ...(linkedUid?{userId:linkedUid,customerAccountEmail:accountToLink!.email}:{}),
          ...(manualSource ? { createdManually: true, manualOrderCreatedAt: now, manualOrderCreatedBy: admin.uid } : { recoveredFromTelegram: true, recoveredAt: now, recoveredByUserId: admin.uid }),
          shippingInfo: { name: customerName, phone, email, paymentMethod: text(request.body?.paymentMethod, 60) || 'MB Way', deliveryMethod, ...shippingAddress },
          items: canonicalItems, statusHistory: [{ status: initialStatus, date: now, notes: quantityReserved ? 'Quantidade reservada. S/N por escolher na preparação da encomenda.' : 'Encomenda criada sem reserva; inventário requer acerto manual.' }], createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
        };
        recordLoyaltyProof();
        transaction.set(orderRef, order);
        transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({
          action,
          actor: { uid: admin.uid, email: admin.email },
          target: { type: 'Encomenda', id: orderId, label: `#${orderId}` },
          before: null,
          after: order,
          summary: manualSource ? 'Encomenda manual criada na administração.' : 'Pedido do Telegram recuperado para a administração.',
          details: { origem: manualSource ? 'manual' : 'telegram', stockDeducted, stockReconciliationRequired },
          requestId,
        }));
        return withDocument({ ...order, id: orderId });
      }

      if (!orderSnapshot.exists) throw new ApiError(404, 'Encomenda não encontrada.');
      const order = orderSnapshot.data() ?? {};
      let reverseLoyalty=()=>{};
      if(action==='set_status'&&['Cancelado','Devolvido'].includes(String(request.body?.status)))reverseLoyalty=await prepareLoyaltyReversal(database,transaction,orderId,Date.now(),true);
      if(action==='review_request'&&request.body?.decision==='approve'){
        const cancellation=request.body?.requestKind==='cancellation';
        const req=order[cancellation?'cancellationRequest':'returnRequest'];
        const full=cancellation&&(req?.type!=='PARCIAL'||(Array.isArray(req?.items)&&req.items.reduce((n:number,i:DocumentData)=>n+Number(i.quantity||0),0)>=cleanItems(order).reduce((n,i)=>n+i.quantity,0)));
        reverseLoyalty=await prepareLoyaltyReversal(database,transaction,orderId,Date.now(),full);
      }
      if (Number(order.afterSalesCount ?? 0) > 0 && (
        ['correct_fulfillment_serials', 'delete_cancelled_order', 'cancel_preorder'].includes(action)
        || (action === 'set_status' && !['Enviado', 'Entregue'].includes(String(request.body?.status)))
        || (action === 'review_request' && request.body?.requestKind === 'cancellation' && request.body?.decision === 'approve')
      )) throw new ApiError(409, 'Esta encomenda tem pós-venda registado. Use Devoluções e trocas para preservar os S/N, o stock e os movimentos financeiros.');

      if (action === 'confirm_fixed_color') {
        const productId = Number(request.body?.productId);
        if (!Number.isSafeInteger(productId) || productId <= 0) throw new ApiError(400, 'Produto inválido.');
        const productSnapshot = await transaction.get(database.collection('products_public').doc(String(productId)));
        if (!productSnapshot.exists) throw new ApiError(404, 'Produto não encontrado.');
        let result;
        try {
          result = confirmedOrderColorUpdate(order, { ...productSnapshot.data(), id: productId }, text(request.body?.color, 120));
        } catch (cause) {
          throw new ApiError(409, cause instanceof Error ? cause.message : 'Não foi possível confirmar a cor.');
        }
        if (!result.changed) return withDocument({ ...order, id: orderId }, false);
        transaction.update(orderRef, result.update);
        transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({
          action, actor: { uid: admin.uid, email: admin.email },
          target: { type: 'Encomenda', id: orderId, label: `#${orderId}` },
          before: { productId, color: null }, after: { productId, color: result.color },
          summary: 'Cor fixa do artigo confirmada pelo administrador. Sem alteração de stock ou variante.', requestId,
        }));
        return withDocument({ ...order, ...result.update, id: orderId });
      }

      if (action === 'link_customer_account') {
        const account = accountToLink!;
        const currentUserId = text(order.userId, 160);
        if (currentUserId && currentUserId !== account.uid) {
          throw new ApiError(409, 'Esta encomenda já está associada a outra conta. Confirme a conta antes de alterar esta ligação.');
        }
        if (currentUserId === account.uid) return withDocument({ ...order, id: orderId }, false);

        const accountRef = database.collection('users').doc(account.uid);
        const accountSnapshot = await transaction.get(accountRef);
        const history = Array.isArray(order.statusHistory) ? order.statusHistory : [];
        const linkNote = `Associada à conta ${account.email} pelo administrador.`;
        const update: DocumentData = {
          userId: account.uid,
          customerAccountEmail: account.email,
          statusHistory: [...history, { status: String(order.status || 'Processamento'), date: now, notes: linkNote }],
          updatedAt: FieldValue.serverTimestamp(),
        };

        if (!accountSnapshot.exists) {
          transaction.set(accountRef, {
            uid: account.uid,
            email: account.email,
            name: account.name || text(order.shippingInfo?.name, 120) || 'Cliente',
            addresses: [],
            wishlist: [],
            loyaltyPoints: 0,
            pointsHistory: [],
            totalSpent: 0,
            tier: 'Bronze',
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        }

        transaction.update(orderRef, update);
        transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({
          action,
          actor: { uid: admin.uid, email: admin.email },
          target: { type: 'Encomenda', id: orderId, label: `#${orderId}` },
          before: order,
          after: { ...order, ...update },
          summary: 'Encomenda associada à conta de cliente indicada.',
          details: { accountLinked: true },
          requestId,
        }));
        return withDocument({ ...order, ...update, id: orderId });
      }

      const preorder = order.preorder && typeof order.preorder === 'object' && !Array.isArray(order.preorder)
        ? order.preorder as DocumentData
        : null;

      if (action === 'delete_cancelled_order') {
        const issue = cancelledOrderDeletionIssue({
          status: order.status,
          stockDeducted: order.stockDeducted,
          stockRestoredAt: order.stockRestoredAt,
          stockReservationMode: order.stockReservationMode,
          stockReservationReleasedAt: order.stockReservationReleasedAt,
          hasInventoryItems: cleanItems(order).length > 0,
          preorder,
        });
        if (issue) throw new ApiError(409, issue);

        transaction.delete(orderRef);
        // The order disappears completely from the dashboard and customer area.
        // We retain only this administrative audit trace, not the order itself.
        transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({
          action,
          actor: { uid: admin.uid, email: admin.email },
          target: { type: 'Encomenda', id: orderId, label: `#${orderId}` },
          before: order,
          after: null,
          summary: 'Encomenda cancelada eliminada da área administrativa.',
          requestId,
        }));
        return withDocument({ id: orderId, status: 'Cancelado' }, true);
      }

      if (action === 'confirm_preorder_deposit' || action === 'confirm_preorder_balance' || action === 'cancel_preorder') {
        if (!preorder || preorder.kind !== 'PREORDER') throw new ApiError(409, 'Esta encomenda não é uma pré-reserva.');
        const preorderStatus = text(preorder.status, 50);
        const heldLines = preorderLines(preorder);
        if (!heldLines.length) throw new ApiError(409, 'A pré-reserva não tem produtos válidos associados.');

        if (action === 'confirm_preorder_deposit') {
          if (preorderStatus === 'DEPOSIT_RECEIVED' || preorderStatus === 'BALANCE_RECEIVED' || preorderStatus === 'FULFILLED') return withDocument({ ...order, id: orderId }, false);
          if (preorderStatus !== 'DEPOSIT_PENDING') throw new ApiError(409, 'Esta pré-reserva já foi cancelada ou expirou.');
          const updatedPreorder = { ...preorder, status: 'DEPOSIT_RECEIVED', depositReceivedAt: now };
          const update = { status: 'Processamento', preorder: updatedPreorder, updatedAt: FieldValue.serverTimestamp(), statusHistory: FieldValue.arrayUnion({ status: 'Sinal recebido', date: now, notes: 'Sinal de 50% confirmado pela administração.' }) };
          transaction.update(orderRef, update);
          transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({ action, actor: { uid: admin.uid, email: admin.email }, target: { type: 'Pré-reserva', id: orderId, label: `#${orderId}` }, before: order, after: { ...order, status: 'Processamento', preorder: updatedPreorder }, summary: 'Sinal de 50% confirmado.', requestId }));
          return withDocument({ ...order, ...update, id: orderId });
        }

        if (action === 'confirm_preorder_balance') {
          if (preorderStatus === 'BALANCE_RECEIVED' || preorderStatus === 'FULFILLED') return withDocument({ ...order, id: orderId }, false);
          if (preorderStatus !== 'DEPOSIT_RECEIVED') throw new ApiError(409, 'Confirme primeiro a receção do sinal de 50%.');
          const updatedPreorder = { ...preorder, status: 'BALANCE_RECEIVED', balanceReceivedAt: now };
          const update = { status: 'Pago', preorder: updatedPreorder, updatedAt: FieldValue.serverTimestamp(), statusHistory: FieldValue.arrayUnion({ status: 'Saldo recebido', date: now, notes: 'Saldo da pré-reserva confirmado. Pode preparar a expedição quando houver stock físico.' }) };
          transaction.update(orderRef, update);
          transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({ action, actor: { uid: admin.uid, email: admin.email }, target: { type: 'Pré-reserva', id: orderId, label: `#${orderId}` }, before: order, after: { ...order, status: 'Pago', preorder: updatedPreorder }, summary: 'Saldo da pré-reserva confirmado.', requestId }));
          return withDocument({ ...order, ...update, id: orderId });
        }

        if (preorderStatus === 'FULFILLED') throw new ApiError(409, 'Uma pré-reserva já entregue não pode ser cancelada por este atalho.');
        if (preorderStatus === 'CANCELLED' || preorderStatus === 'EXPIRED') return withDocument({ ...order, id: orderId }, false);
        const productIds = [...new Set(heldLines.map((line) => line.productId))];
        const cancellationContexts = await Promise.all(productIds.map(async (productId) => {
          const productRef = database.collection('products_public').doc(String(productId));
          const [productSnapshot, inventorySnapshot, reservationsSnapshot] = await Promise.all([
            transaction.get(productRef),
            transaction.get(database.collection('products_inventory').where('publicProductId', '==', productId)),
            transaction.get(database.collection('stock_reservations').where('productId', '==', productId)),
          ]);
          if (!productSnapshot.exists) throw new ApiError(409, `O produto ${productId} desta pré-reserva já não existe no catálogo.`);
          return { productId, productRef, product: productSnapshot.data() ?? {}, inventorySnapshot, reservationsSnapshot };
        }));
        const held = preorder.capacityHeld === true ? heldLines.reduce((sum, line) => sum + line.quantity, 0) : 0;
        const updatedPreorder = { ...preorder, status: 'CANCELLED', capacityHeld: false, capacityReleasedAt: now };
        const update = { status: 'Cancelado', preorder: updatedPreorder, updatedAt: FieldValue.serverTimestamp(), statusHistory: FieldValue.arrayUnion({ status: 'Cancelado', date: now, notes: 'Pré-reserva cancelada e vaga libertada pela administração.' }) };
        for (const context of cancellationContexts) {
          const reservationsForProjection = context.reservationsSnapshot.docs
            .filter((document) => document.id !== preorderReservationId(orderId) && document.data()?.orderId !== orderId && document.data()?.ownerKey !== `preorder:${orderId}`)
            .map((document) => ({ id: document.id, ...document.data() } as ReservationData));
          const lotsForProjection = context.inventorySnapshot.docs.map((document) => ({ id: document.id, ...document.data() } as LotData));
          let productPreorder = context.product.preorder && typeof context.product.preorder === 'object' ? context.product.preorder as DocumentData : {};
          for (const line of heldLines.filter((item) => item.productId === context.productId)) productPreorder = releasePreorderCapacity(productPreorder, { ...line, capacityHeld: preorder.capacityHeld });
          transaction.update(context.productRef, { ...projectPublicStock(context.productId, context.product, lotsForProjection, reservationsForProjection), preorder: productPreorder, stockUpdatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
          for (const document of context.reservationsSnapshot.docs.filter((document) => document.id === preorderReservationId(orderId) || document.data()?.orderId === orderId || document.data()?.ownerKey === `preorder:${orderId}`)) transaction.delete(document.ref);
        }
        transaction.update(orderRef, update);
        transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({ action, actor: { uid: admin.uid, email: admin.email }, target: { type: 'Pré-reserva', id: orderId, label: `#${orderId}` }, before: order, after: { ...order, status: 'Cancelado', preorder: updatedPreorder }, summary: 'Pré-reserva cancelada e vaga libertada.', details: { capacityReleased: held }, requestId }));
        return withDocument({ ...order, ...update, id: orderId });
      }

      if (action === 'fulfill_order' || action === 'correct_fulfillment_serials') {
        if (amendmentBlocksDispatch(order)) throw new ApiError(409, 'Confirme o pagamento da alteração antes de expedir.');
        const correctingSerials = action === 'correct_fulfillment_serials';
        // Se a primeira resposta se perder depois do commit, a repetição do mesmo
        // pedido deve confirmar o resultado já guardado, não apresentar um erro.
        if (!correctingSerials && isOrderFulfillmentComplete(order)) return withDocument({ ...order, id: orderId }, false);
        if (correctingSerials && !isOrderFulfillmentComplete(order)) throw new ApiError(409, 'Só é possível corrigir S/N depois de concluir a expedição ou entrega.');
        if (!correctingSerials && preorder?.kind === 'PREORDER' && preorder.status !== 'BALANCE_RECEIVED') throw new ApiError(409, 'Registe primeiro o sinal e o saldo da pré-reserva antes de expedir.');
        if (['Cancelado', 'Devolvido'].includes(String(order.status ?? ''))) throw new ApiError(409, 'Uma encomenda cancelada ou devolvida não pode ser expedida.');
        const rawSelections: unknown[] = Array.isArray(request.body?.selections) ? request.body.selections : [];
        const selections = rawSelections.map((raw) => {
          const selection = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
          const serialNumber = text(selection.serialNumber, 160).toUpperCase();
          const itemIndex = Number(selection.itemIndex);
          if (!serialNumber || !Number.isInteger(itemIndex) || itemIndex < 0) throw new ApiError(400, 'A seleção de S/N é inválida.');
          return { serialNumber, itemIndex };
        });
        const serialNumbers = selections.length
          ? selections.map((selection) => selection.serialNumber)
          : Array.isArray(request.body?.serialNumbers)
            ? request.body.serialNumbers.map((value: unknown) => text(value, 160).toUpperCase()).filter(Boolean)
            : [];
        if (serialNumbers.length > 100) throw new ApiError(400, 'Foram indicados demasiados S/N para esta expedição.');
        const orderPackages = Array.isArray(order.packages)
          ? order.packages.filter((pkg: unknown): pkg is FulfillmentPackage => Boolean(pkg && typeof pkg === 'object'))
          : [];
        const rootOrderItems: DocumentData[] = Array.isArray(order.items) ? order.items.filter((item: unknown) => item && typeof item === 'object') : [];
        if (!orderPackages.length && Array.isArray(order.items) && rootOrderItems.length !== order.items.length) {
          throw new ApiError(409, 'Esta encomenda contém artigos antigos sem referência de produto e não pode ser expedida automaticamente.');
        }
        const orderItems: DocumentData[] = orderPackages.length ? fulfillmentItemsFromPackages(orderPackages) : rootOrderItems;
        if (!orderItems.length || orderItems.some((item) => !Number.isInteger(Number(item.quantity)) || Number(item.quantity) <= 0 || (item.isCustom !== true && (!Number.isInteger(Number(item.productId)) || Number(item.productId) <= 0)))) {
          throw new ApiError(409, 'Esta encomenda contém artigos antigos ou inválidos e não pode ser expedida automaticamente.');
        }
        if (selections.some((selection) => selection.itemIndex >= orderItems.length)) throw new ApiError(400, 'A seleção de S/N já não corresponde aos artigos desta encomenda. Atualize a dashboard.');
        if (selections.some((selection) => orderItems[selection.itemIndex]?.isCustom === true)) throw new ApiError(400, 'Os artigos por pedido não têm S/N para validar.');
        const inventoryItems = orderItems.filter((item) => item.isCustom !== true);
        const inventoryQuantity = inventoryItems.reduce((sum, item) => sum + Math.max(0, Number(item.quantity ?? 0)), 0);
        if (serialNumbers.length !== inventoryQuantity) throw new ApiError(400, inventoryQuantity ? 'Indique os S/N de todas as unidades do catálogo a expedir.' : 'Esta encomenda não precisa de S/N.');
        const productIds = [...new Set(inventoryItems.map((item) => Number(item.productId)).filter((id) => Number.isInteger(id) && id > 0))];

        const contexts = await Promise.all(productIds.map(async (productId) => {
          const productRef = database.collection('products_public').doc(String(productId));
          const [productSnapshot, lotsSnapshot, reservationsSnapshot] = await Promise.all([
            transaction.get(productRef),
            transaction.get(database.collection('products_inventory').where('publicProductId', '==', productId)),
            transaction.get(database.collection('stock_reservations').where('productId', '==', productId)),
          ]);
          if (!productSnapshot.exists || lotsSnapshot.empty) throw new ApiError(409, `O produto ${productId} não tem inventário disponível.`);
          return {
            productId,
            productRef,
            product: productSnapshot.data() ?? {},
            lots: lotsSnapshot.docs.map((document) => {
              const lot = document.data();
              return {
                ...lot,
                id: document.id,
                ...(lot.units !== undefined ? { units: inventoryUnits(lot.units, document.id) } : {}),
              } as FulfillmentLot;
            }),
            lotRefs: new Map(lotsSnapshot.docs.map((document) => [document.id, document.ref])),
            reservations: reservationsSnapshot.docs.map((document) => ({ id: document.id, ...document.data() } as ReservationData)).filter((item) => toMillis(item.expiresAt) > Date.now()),
          };
        }));
        const isPickup = order.shippingInfo?.deliveryMethod === 'Pickup' || order.status === 'Levantamento em Loja';
        const userRef = !correctingSerials && isPickup && typeof order.userId === 'string' && order.userId && !order.pointsAwarded ? database.collection('users').doc(order.userId) : null;
        const userSnapshot = userRef ? await transaction.get(userRef) : null;
        const preparedCorrection = correctingSerials
          ? prepareLotsForFulfillmentSerialCorrection(contexts.flatMap((context) => context.lots), serialNumbers)
          : { lots: contexts.flatMap((context) => context.lots), movedUnits: [] };
        if (!correctingSerials && order.stockReservationMode === QUANTITY_RESERVATION_MODE) {
          for (const context of contexts) {
            const holds = context.reservations.filter(r => ownsOrderHold(r, orderId));
            const expected = orderQuantityHolds(orderId, inventoryItems).filter(h => h.productId === context.productId);
            if (expected.some(h => holds.filter(r => normalizeVariant(r.variantKey ?? r.variantName) === h.variantKey).reduce((sum, r) => sum + Number(r.quantity ?? 0), 0) !== h.quantity)) {
              throw new ApiError(409, 'A quantidade reservada já não corresponde à encomenda. Atualize os dados.');
            }
          }
        }
        let plan: { updatedLots: FulfillmentLot[]; itemUnitIds: string[][]; itemSerials: string[][]; serialNumbers: string[]; totalProductCost: number };
        if (!inventoryItems.length) {
          plan = { updatedLots: [], itemUnitIds: orderItems.map(() => []), itemSerials: orderItems.map(() => []), serialNumbers: [], totalProductCost: 0 };
        } else {
          try {
            plan = planStoredOrderFulfillment({
              orderId,
              orderItems,
              lots: preparedCorrection.lots,
              serialNumbers,
              ...(selections.length ? { serialItemIndexes: selections.map((selection) => selection.itemIndex) } : {}),
              ...(correctingSerials ? { stockDeducted: true } : typeof order.stockDeducted === 'boolean' ? { stockDeducted: order.stockDeducted } : {}),
              ...(!correctingSerials && order.stockReconciliationRequired === true ? { stockReconciliationRequired: true } : {}),
              ...(!correctingSerials ? { stockReservationMode: order.stockReservationMode } : {}),
              customerName: text(order.shippingInfo?.name, 140),
              customerEmail: text(order.shippingInfo?.email, 180).toLowerCase(),
              fulfilledAt: now,
            });
          } catch (error) {
            if (error instanceof FulfillmentError) throw new ApiError(409, error.message);
            throw error;
          }
        }

        const updatedById = new Map<string, FulfillmentLot>(plan.updatedLots.map((lot: FulfillmentLot) => [lot.id, lot]));
        if (!correctingSerials && order.stockReservationMode === QUANTITY_RESERVATION_MODE) {
          for (const context of contexts) {
            const lots = context.lots.map(lot => updatedById.get(lot.id) ?? lot);
            const otherRecords = context.reservations.filter(r => !ownsOrderHold(r, orderId)).map(r => toReservationRecord({ id: r.id, data: () => r } as any)).filter((r): r is NonNullable<typeof r> => !!r);
            const allocated = allocateReservationSummaries(lots.map(lot => ({ id: lot.id, data: () => lot })) as any, otherRecords);
            if ([...allocated.values()].reduce((a,b) => a+b, 0) < otherRecords.reduce((n,r) => n+r.quantity, 0)) throw new ApiError(409, 'O stock restante não cobre as outras reservas. Verifique o inventário antes de expedir.');
          }
        }
        for (const context of contexts) {
          const projectedLots = context.lots.map((lot) => updatedById.get(lot.id) ?? lot);
          for (const lot of projectedLots) {
            const ref = context.lotRefs.get(lot.id);
            if (!ref) continue;
            const originalLot = context.lots.find((item) => item.id === lot.id);
            const lotChanged = Boolean(originalLot) && JSON.stringify({
              quantitySold: Number(originalLot?.quantitySold ?? 0),
              status: originalLot?.status,
              units: originalLot?.units ?? [],
            }) !== JSON.stringify({
              quantitySold: Number(lot.quantitySold ?? 0),
              status: lot.status,
              units: lot.units ?? [],
            });
            if (lotChanged) {
              transaction.update(ref, { quantitySold: Number(lot.quantitySold ?? 0), status: lot.status, units: lot.units ?? [] });
              transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({
                action: correctingSerials ? 'correct_fulfillment_serials_stock' : 'fulfill_order_stock',
                actor: { uid: admin.uid, email: admin.email },
                target: { type: 'Lote', id: lot.id, label: String(lot.name || `Lote ${lot.id}`) },
                before: originalLot,
                after: lot,
                summary: correctingSerials ? `S/N corrigidos na encomenda #${orderId}.` : `Stock abatido ao preparar a encomenda #${orderId}.`,
                details: { orderId, productId: context.productId },
                requestId,
              }));
            }
          }
          const preorderProductLines = preorder?.kind === 'PREORDER' ? preorderLines(preorder).filter((line) => line.productId === context.productId) : [];
          const releaseReservation = !correctingSerials && preorder?.kind === 'PREORDER' && preorder.capacityHeld === true && preorderProductLines.length > 0;
          const releaseOrderHold = !correctingSerials && order.stockReservationMode === QUANTITY_RESERVATION_MODE;
          const reservationsForProjection = releaseReservation
            ? context.reservations.filter((reservation: any) => String(reservation.id ?? '') !== preorderReservationId(orderId) && reservation.orderId !== orderId && reservation.ownerKey !== `preorder:${orderId}`)
            : releaseOrderHold ? context.reservations.filter(r => !ownsOrderHold(r, orderId)) : context.reservations;
          const productUpdate: DocumentData = { ...projectPublicStock(context.productId, context.product, projectedLots, reservationsForProjection), stockUpdatedAt: FieldValue.serverTimestamp() };
          if (releaseReservation) {
            let productPreorder = context.product.preorder && typeof context.product.preorder === 'object' ? context.product.preorder as DocumentData : {};
            for (const line of preorderProductLines) productPreorder = releasePreorderCapacity(productPreorder, { ...line, capacityHeld: true });
            productUpdate.preorder = productPreorder;
            for (const reservation of context.reservations.filter((item: any) => String(item.id ?? '') === preorderReservationId(orderId) || item.orderId === orderId || item.ownerKey === `preorder:${orderId}`)) {
              if (reservation.id) transaction.delete(database.collection('stock_reservations').doc(String(reservation.id)));
            }
          }
          if (releaseOrderHold) {
            for (const hold of context.reservations.filter(r => ownsOrderHold(r, orderId))) transaction.delete(database.collection('stock_reservations').doc(String(hold.id)));
          }
          const projectedSnapshots = projectedLots.map(lot => ({ id: lot.id, ref: context.lotRefs.get(lot.id), data: () => lot }));
          const activeRecords = reservationsForProjection.map(r => toReservationRecord({ id: r.id, data: () => r } as any)).filter((r): r is NonNullable<typeof r> => !!r);
          syncInventoryReservedSummary(transaction, projectedSnapshots as any, activeRecords);
          transaction.update(context.productRef, productUpdate);
        }

        const status = correctingSerials ? String(order.status ?? (isPickup ? 'Entregue' : 'Enviado')) : isPickup ? 'Entregue' : 'Enviado';
        const requestedTrackingNumber = correctingSerials ? text(order.trackingNumber, 150) : isPickup ? '' : text(request.body?.trackingNumber, 150);
        const packageTrackingNumbers = !correctingSerials && Array.isArray(request.body?.packageTrackingNumbers)
          ? request.body.packageTrackingNumbers.slice(0, orderPackages.length).map((value: unknown) => isPickup ? '' : text(value, 150))
          : undefined;
        const updatedItems = orderItems.map((item, index) => ({
          ...item,
          unitIds: plan.itemUnitIds[index] ?? [],
          serialNumbers: plan.itemSerials[index] ?? [],
        }));
        const updatedPackages = orderPackages.length ? applyFulfillmentToPackages({
          packages: orderPackages,
          itemUnitIds: plan.itemUnitIds,
          itemSerials: plan.itemSerials,
          packageTrackingNumbers,
          fallbackTrackingNumber: requestedTrackingNumber,
        }) : [];
        const trackingNumber = requestedTrackingNumber
          || updatedPackages.map((pkg) => text(pkg.trackingNumber, 150)).find(Boolean)
          || '';
        const customProductCost = orderItems.filter((item) => item.isCustom === true).reduce((sum, item) => sum + Math.max(0, Number(item.unitCost ?? 0)) * Math.max(0, Number(item.quantity ?? 0)), 0);
        const update: DocumentData = {
          ...(orderPackages.length ? { packages: updatedPackages } : { items: updatedItems }),
          status,
          fulfillmentStatus: 'COMPLETED',
          ...(correctingSerials ? { serialsCorrectedAt: now, serialsCorrectedBy: admin.email } : { fulfilledAt: now, fulfilledBy: admin.email }),
          serialNumbersUsed: plan.serialNumbers,
          totalProductCost: Math.round((plan.totalProductCost + customProductCost) * 100) / 100,
          trackingNumber: trackingNumber || null,
          stockDeducted: true,
          ...(order.stockReservationMode === QUANTITY_RESERVATION_MODE ? { stockReservationReleasedAt: now } : {}),
          stockReconciliationRequired: false,
          updatedAt: FieldValue.serverTimestamp(),
          statusHistory: FieldValue.arrayUnion({ status: correctingSerials ? 'S/N corrigidos' : status, date: now, notes: correctingSerials ? 'Identificadores da expedição corrigidos sem alterar a quantidade total vendida.' : inventoryItems.length ? (isPickup ? 'Levantamento validado por S/N na All-Shop 3.0' : `Expedição validada por S/N na All-Shop 3.0${trackingNumber ? ` · Rastreio: ${trackingNumber}` : ''}`) : (isPickup ? 'Levantamento de artigo por pedido confirmado' : `Artigo por pedido expedido${trackingNumber ? ` · Rastreio: ${trackingNumber}` : ''}`) }),
        };
        if (!correctingSerials && preorder?.kind === 'PREORDER') update.preorder = { ...preorder, status: 'FULFILLED', capacityHeld: false, capacityReleasedAt: now };
        if (userSnapshot?.exists && userRef) {
          const user = userSnapshot.data() ?? {};
          const multiplier = loyaltyMultiplier(user.tier);
          const points = Math.floor(Math.max(0, Number(order.total ?? 0)) * multiplier);
          transaction.update(userRef, { loyaltyPoints: Math.max(0, Number(user.loyaltyPoints ?? 0)) + points });
          update.pointsAwarded = true;
        }
        transaction.update(orderRef, update);
        if (inventoryItems.length) transaction.set(database.collection('stock_movements').doc(), { type: correctingSerials ? 'SERIAL_CORRECTION' : 'SALE', orderId, items: updatedItems.filter((item: DocumentData) => item.isCustom !== true).map((item: DocumentData) => ({ productId: item.productId, quantity: item.quantity, unitIds: item.unitIds, serialNumbers: item.serialNumbers })), ...(correctingSerials ? { previousSerialNumbers: Array.isArray(order.serialNumbersUsed) ? order.serialNumbersUsed : [], movedUnitIdentities: preparedCorrection.movedUnits } : { totalValue: Number(order.total ?? 0) }), createdAt: now, createdBy: admin.email });
        transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({
          action,
          actor: { uid: admin.uid, email: admin.email },
          target: { type: 'Encomenda', id: orderId, label: `#${orderId}` },
          before: order,
          after: { ...order, ...update, statusHistory: order.statusHistory },
          summary: correctingSerials ? 'S/N da expedição corrigidos.' : isPickup ? 'Levantamento validado.' : 'Expedição confirmada.',
          details: correctingSerials ? { previousSerialNumbers: (Array.isArray(order.serialNumbersUsed) ? order.serialNumbersUsed : []).join(', ') || 'Sem S/N', serialNumbers: plan.serialNumbers.join(', ') || 'Sem S/N', movedUnitIdentities: preparedCorrection.movedUnits } : { serialNumbers: plan.serialNumbers.join(', ') || 'Sem S/N', trackingNumber: trackingNumber || '—' },
          requestId,
        }));
        return withDocument({ ...order, ...update, id: orderId });
      }

      let update: DocumentData = { updatedAt: FieldValue.serverTimestamp() };
      let restockContexts: RestockContext[] = [];
      let quantityRelease: Awaited<ReturnType<typeof prepareQuantityRelease>> = [];
      let manualConfirmationPlan: ManualConfirmationContext[] = [];
      let manualConfirmation = false;

      if (action === 'update_tracking') {
        const requestedTrackingNumber = text(request.body?.trackingNumber, 150);
        const orderPackages = Array.isArray(order.packages) ? order.packages.filter((pkg: unknown) => pkg && typeof pkg === 'object') as DocumentData[] : [];
        const packageTrackingNumbers = Array.isArray(request.body?.packageTrackingNumbers)
          ? request.body.packageTrackingNumbers.slice(0, orderPackages.length).map((value: unknown) => text(value, 150))
          : undefined;
        if (orderPackages.length) {
          update.packages = orderPackages.map((pkg, index) => {
            const hasOverride = Array.isArray(packageTrackingNumbers);
            const packageTracking = hasOverride
              ? packageTrackingNumbers?.[index] ?? ''
              : text(pkg.trackingNumber, 150) || requestedTrackingNumber;
            return { ...pkg, trackingNumber: packageTracking || null };
          });
          update.trackingNumber = requestedTrackingNumber
            || update.packages.map((pkg: DocumentData) => text(pkg.trackingNumber, 150)).find(Boolean)
            || '';
        } else {
          update.trackingNumber = requestedTrackingNumber;
        }
        const sameRootTracking = text(order.trackingNumber, 150) === text(update.trackingNumber, 150);
        const samePackageTracking = !orderPackages.length || orderPackages.every((pkg, index) =>
          text(pkg.trackingNumber, 150) === text(update.packages?.[index]?.trackingNumber, 150));
        if (sameRootTracking && samePackageTracking) return withDocument({ ...order, id: orderId }, false);
      }

      if (action === 'set_status') {
        const status = text(request.body?.status, 60);
        manualConfirmation = request.body?.manualConfirmation === true;
        if (['Enviado', 'Entregue', 'Levantamento em Loja'].includes(status) && amendmentBlocksDispatch(order)) throw new ApiError(409, 'Confirme o pagamento da alteração antes de expedir.');
        if (status === 'Pago' && order.amendmentPayment) update.amendmentPayment = settledAmendmentPayment(order, now);
        if (!STATUSES.has(status)) throw new ApiError(400, 'Estado inválido.');
        if (preorder?.kind === 'PREORDER' && status === 'Cancelado') {
          throw new ApiError(409, 'Cancele esta pré-reserva pelo botão próprio para libertar a vaga corretamente.');
        }
        if (status === String(order.status ?? 'Pendente')) return withDocument({ ...order, id: orderId }, false);
        if (['Cancelado', 'Devolvido'].includes(String(order.status ?? ''))) {
          throw new ApiError(409, 'Uma encomenda cancelada ou devolvida fica fechada e não pode ser reaberta.');
        }
        if (order.status === 'Entregue' && status === 'Enviado') throw new ApiError(409, 'Uma encomenda entregue não pode voltar ao estado enviado.');
        if (status === 'Enviado' && !isOrderFulfillmentComplete(order)) throw new ApiError(409, 'Use “Preparar e expedir” para validar os S/N antes de marcar como enviado.');
        if (status === 'Entregue' && !isOrderFulfillmentComplete(order) && order.status !== 'Enviado') throw new ApiError(409, 'Valide primeiro a expedição e os S/N desta encomenda.');
        if (order.awaitingCustomerConfirmation === true || order.status === 'A confirmar') {
          if (status !== 'Cancelado' && (status !== 'Processamento' || !manualConfirmation)) {
            throw new ApiError(409, 'Esta encomenda ainda aguarda a confirmação do cliente. Use a confirmação manual explícita ou cancele-a.');
          }
          if (status === 'Processamento') {
            manualConfirmationPlan = await prepareManualConfirmation(transaction, database, orderId, order);
            update.awaitingCustomerConfirmation = false;
            update.confirmationManuallyConfirmedAt = now;
            update.confirmationManuallyConfirmedBy = admin.uid;
            update.stockDeducted = false;
            update.stockReservationMode = QUANTITY_RESERVATION_MODE;
          }
        }
        if (status === 'Cancelado') {
          if (order.stockReservationMode === QUANTITY_RESERVATION_MODE && order.stockDeducted !== true) quantityRelease = await prepareQuantityRelease(transaction, database, orderId, cleanItems(order).map(i => ({ ...i, selectedVariant: i.variant })));
          else restockContexts = await prepareRestock(transaction, orderId, order);
        }
        const userRef = typeof order.userId === 'string' && order.userId ? database.collection('users').doc(order.userId) : null;
        const needsUser = Boolean(userRef && ((status === 'Entregue' && !order.pointsAwarded) || status === 'Cancelado'));
        const userSnapshot = needsUser && userRef ? await transaction.get(userRef) : null;
        update = { ...update, status, statusHistory: FieldValue.arrayUnion({ status, date: now, notes: manualConfirmation ? 'Confirmação manual pelo administrador. Quantidade reservada; S/N por escolher na preparação.' : 'Estado alterado na All-Shop 3.0' }) };
        if (status === 'Cancelado' && restockContexts.length) { update.stockRestoredAt = now; update.stockRestoredItems = cleanItems(order); }
        if (order.cancellationRequest?.status === 'Pendente' && status === 'Cancelado') update.cancellationRequest = { ...order.cancellationRequest, status: 'Aprovado', reviewedAt: now, reviewedByUserId: admin.uid };

        if (userSnapshot?.exists && userRef) {
          const user = userSnapshot.data() ?? {};
          const total = Math.max(0, Number(order.total ?? 0));
          const multiplier = loyaltyMultiplier(user.tier);
          const points = Math.floor(total * multiplier);
          if (status === 'Entregue' && !order.pointsAwarded) {
            transaction.update(userRef, { loyaltyPoints: Math.max(0, Number(user.loyaltyPoints ?? 0)) + points });
            update.pointsAwarded = true;
          } else if (status === 'Cancelado') {
            const totalSpent = Math.max(0, Number(user.totalSpent ?? 0) - total);
            transaction.update(userRef, { loyaltyPoints: Math.max(0, Number(user.loyaltyPoints ?? 0) - (order.pointsAwarded ? points : 0)), totalSpent, tier: greaterTier(user.tier,totalSpent >= 600 ? 'Ouro' : totalSpent >= 250 ? 'Prata' : 'Bronze') });
            if (order.pointsAwarded) update.pointsAwarded = false;
          }
        }
        if (manualConfirmationPlan.length) {
          for (const context of manualConfirmationPlan) {
            const activeReservations = context.reservations.filter((reservation) => toMillis(reservation.expiresAt) > Date.now() && !ownsOrderHold(reservation, orderId));
            const reservationsForProjection = [...activeReservations, ...context.holds];
            for (const hold of context.holds) transaction.set(database.collection('stock_reservations').doc(String(hold.id)), { ...hold, createdAt: FieldValue.serverTimestamp() });
            const activeRecords = reservationsForProjection.map((reservation) => toReservationRecord({ id: String(reservation.id), data: () => reservation } as any)).filter((record): record is NonNullable<typeof record> => !!record);
            syncInventoryReservedSummary(transaction, context.batchSnapshots as any, activeRecords);
            transaction.update(context.productRef, { ...projectPublicStock(context.productId, context.product, context.lots, reservationsForProjection), stockUpdatedAt: FieldValue.serverTimestamp() });
          }
        }
      }

      if (action === 'review_request') {
        const kind = request.body?.requestKind === 'return' ? 'return' : request.body?.requestKind === 'cancellation' ? 'cancellation' : null;
        const decision = request.body?.decision === 'approve' ? 'approve' : request.body?.decision === 'reject' ? 'reject' : null;
        if (!kind || !decision) throw new ApiError(400, 'Decisão inválida.');
        if (preorder?.kind === 'PREORDER' && kind === 'cancellation' && decision === 'approve') {
          throw new ApiError(409, 'Cancele esta pré-reserva pelo botão próprio para libertar a vaga corretamente.');
        }
        const field = kind === 'return' ? 'returnRequest' : 'cancellationRequest';
        const completedDecision = decision === 'approve' ? 'Aprovado' : 'Rejeitado';
        if (order[field]?.status === completedDecision) return withDocument({ ...order, id: orderId }, false);
        if (order[field]?.status !== 'Pendente') throw new ApiError(409, 'Este pedido já não está pendente. Atualize a dashboard.');
        update[field] = { ...order[field], status: completedDecision, reviewNote: text(request.body?.reviewNote), reviewedAt: now, reviewedByUserId: admin.uid };
        update.statusHistory = FieldValue.arrayUnion({ status: `${kind === 'return' ? 'Devolução' : 'Cancelamento'} ${decision === 'approve' ? 'aprovado' : 'recusado'}`, date: now, notes: text(request.body?.reviewNote) || 'Decisão registada na All-Shop 3.0' });
        if (kind === 'cancellation' && decision === 'approve') {
          const allItems = cleanItems(order);
          const partial = order[field]?.type === 'PARCIAL';
          const requested = partial && Array.isArray(order[field]?.items) ? order[field].items.map((item: DocumentData) => ({ productId: Number(item.productId), quantity: Math.max(0, Number(item.quantity ?? 0)), variant: text(item.selectedVariant, 120) })).filter((item: { productId: number; quantity: number }) => Number.isInteger(item.productId) && item.productId > 0 && item.quantity > 0) : allItems;
          if (!requested.length) throw new ApiError(409, 'O pedido não contém artigos válidos para cancelar.');
          if (!validateCancellationItems(order, requested)) throw new ApiError(409, 'O pedido de cancelamento contém quantidades inválidas.');
          if (order.stockReservationMode === QUANTITY_RESERVATION_MODE && order.stockDeducted !== true) quantityRelease = await prepareQuantityRelease(transaction, database, orderId, requested.map((i: {productId: number; quantity: number; variant: string}) => ({ ...i, selectedVariant: i.variant })));
          else restockContexts = await prepareRestock(transaction, orderId, order, requested);
          const refund = calculateCancellationRefund(order, requested, partial);
          if (partial) {
            const remaining = applyPartialCancellation(order, requested);
            if (remaining.items) update.items = remaining.items;
            if (Array.isArray(order.packages)) update.packages = remaining.packages;
            update.status = remaining.remainingQuantity > 0 ? String(order.status ?? 'Processamento') : 'Cancelado';
            update.total = Math.max(0, Math.round((Number(order.total ?? 0) - refund) * 100) / 100);
          } else {
            update.status = 'Cancelado';
          }
          if (typeof order.userId === 'string' && order.userId) {
            const userRef = database.collection('users').doc(order.userId); const userSnapshot = await transaction.get(userRef);
            if (userSnapshot.exists) {
              const user = userSnapshot.data() ?? {}; const totalSpent = Math.max(0, Number(user.totalSpent ?? 0) - refund); const multiplier = loyaltyMultiplier(user.tier);
              transaction.update(userRef, { totalSpent, loyaltyPoints: Math.max(0, Number(user.loyaltyPoints ?? 0) - (order.pointsAwarded ? Math.floor(refund * multiplier) : 0)), tier: greaterTier(user.tier,totalSpent >= 600 ? 'Ouro' : totalSpent >= 250 ? 'Prata' : 'Bronze') });
              if (!partial && order.pointsAwarded) update.pointsAwarded = false;
            }
          }
          if (restockContexts.length) { update.stockRestoredAt = now; update.stockRestoredItems = requested; }
        }
      }

      reverseLoyalty();
      applyRestock(transaction, restockContexts);
      applyQuantityRelease(transaction, database, quantityRelease);
      if (quantityRelease.length && update.status === 'Cancelado') update.stockReservationReleasedAt = now;
      transaction.update(orderRef, update);
      transaction.set(database.collection('admin_audit_log').doc(), adminAuditEntry({
        action,
        actor: { uid: admin.uid, email: admin.email },
        target: { type: 'Encomenda', id: orderId, label: `#${orderId}` },
        before: order,
        after: { ...order, ...update, statusHistory: order.statusHistory },
        summary: action === 'set_status' ? 'Estado da encomenda alterado.' : action === 'update_tracking' ? 'Rastreio atualizado.' : 'Pedido do cliente revisto.',
        requestId,
      }));
      const confirmedStates = ['Processamento', 'Pago'];
      const firstConfirmation = action === 'set_status' && preorder?.kind !== 'PREORDER'
        && (order.status ?? 'Pendente') === 'Pendente' && confirmedStates.includes(String(update.status))
        && !(Array.isArray(order.statusHistory) && order.statusHistory.some(entry => confirmedStates.includes(String(entry?.status))));
      return withDocument({ ...order, ...update, id: orderId }, true, firstConfirmation, manualConfirmation && String(update.status) === 'Processamento');
    });
    const result = transactionResult.order;
    const persistedOrderRef = database.collection('orders').doc(transactionResult.documentId);

    let notification: { sentCount: number; failureCount: number } | undefined;
    let telegramNotification: { sent: boolean; skipped: boolean } | undefined;
    if (action === 'fulfill_order' && transactionResult.changed) {
      const attemptedAt = new Date().toISOString();
      try {
        notification = await notifyFulfillment(database, result);
      } catch (notificationError) {
        notification = { sentCount: 0, failureCount: 1 };
      }
      if (result.preorder?.kind === 'PREORDER' && result.preorder?.status === 'FULFILLED') {
        telegramNotification = await notifyTelegramOfFulfilledPreorder(result);
      }
      await persistedOrderRef.update({
        fulfillmentNotification: { ...notification, attemptedAt },
        ...(telegramNotification ? { fulfillmentTelegramNotification: { ...telegramNotification, attemptedAt } } : {}),
      }).catch(() => undefined);
    }
    if (transactionResult.firstConfirmation) {
      try {
        telegramNotification = await notifyTelegramOfRecordedOrder(result);
      } catch {
        console.warn('[order-telegram] O estado foi guardado, mas o aviso Telegram falhou.');
      }
    }
    if (transactionResult.manualConfirmation) {
      try {
        const pushResult = await notifyAdminsOfNewOrder(database, result);
        notification = { sentCount: pushResult.sent, failureCount: pushResult.failed };
      } catch {
        notification = { sentCount: 0, failureCount: 1 };
        console.warn('[admin-push] A confirmação manual foi guardada, mas o aviso push falhou.');
      }
      try {
        telegramNotification = await notifyTelegramOfRecordedOrder(result);
      } catch {
        console.warn('[order-telegram] A confirmação manual foi guardada, mas o aviso Telegram falhou.');
      }
    }
    return response.status(200).json({ success: true, order: result, ...(notification ? { notification } : {}), ...(telegramNotification ? { telegramNotification } : {}) });
  } catch (error) {
    return handleApiError(response, error);
  }
}
