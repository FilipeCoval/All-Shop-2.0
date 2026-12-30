import { couponAvailable, couponHolderAllowed, couponUsageLimit } from '../src/domain/couponPolicy.js';
import { STORE_ADDRESS } from '../storeAddress.js';
import { variantLabel } from '../src/domain/variantLabel.js';
import { loyaltyWritesEnabled } from '../src/server/loyaltyActivation.js';
import { prepareLoyaltyCheckout } from '../src/server/loyaltyWallet.js';
import { LOYALTY_2027_START } from '../src/domain/liveLoyalty.js';
import { checkCampaign } from '../src/server/loyaltyCampaigns.js';
import { excludedCampaignProduct } from '../src/domain/loyaltyCampaign.js';
import type { Request, Response } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../services/firebase-admin.js';
import { getRequestIdentity } from '../services/server/request-identity.js';
import {
  asPositiveInt,
  getBatchPhysical,
  getMatchingBatches,
  makeReservationId,
  normaliseEmail,
  normaliseVariant,
  syncInventoryReservedSummary,
  syncPublicProductStock,
  allocateReservationSummaries,
  toReservationRecord,
  type ReservationRecord,
} from '../services/server/stock-utils.js';
import { normalizeProductAvailabilityMode } from '../src/domain/productAvailability.js';
import { notifyAdminsOfNewOrder } from '../services/server/admin-push.js';
import { fixedFilamentColor, notifyTelegramOfRecordedOrder } from '../services/server/order-telegram.js';
import { adminAuditEntry } from '../src/server/adminAudit.js';
import { orderQuantityHolds, QUANTITY_RESERVATION_MODE } from '../src/server/orderQuantityReservations.js';
import { calculateShippingCost } from '../src/domain/shipping.js';

type RequestedItem = {
  productId: number;
  selectedVariant: string;
  variantKey: string;
  quantity: number;
};

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const validateOrderId = (value: unknown): string | null => {
  const id = String(value || '').trim().replace(/^#+/, '');
  return /^AS-\d{6,12}$/.test(id) ? id : null;
};

const validateShippingInfo = (value: any) => {
  const info = value && typeof value === 'object' ? { ...value } : null;
  if (!info) throw new Error('Dados de entrega inválidos.');

  info.name = String(info.name || '').trim().slice(0, 120);
  info.email = normaliseEmail(info.email);
  info.phone = String(info.phone || '').trim().slice(0, 40);
  info.deliveryMethod = info.deliveryMethod === 'Pickup' ? 'Pickup' : 'Shipping';
  info.paymentMethod = ['MB Way', 'Transferência', 'Cobrança', 'Outro'].includes(info.paymentMethod) ? info.paymentMethod : 'MB Way';

  if (!info.name || !info.email || !info.phone) throw new Error('Preencha nome, email e telemóvel para concluir a encomenda.');
  if (info.deliveryMethod === 'Shipping') {
    for (const key of ['street', 'doorNumber', 'zip', 'city']) {
      info[key] = String(info[key] || '').trim().slice(0, 160);
      if (!info[key]) throw new Error('Preencha a morada completa para envio.');
    }
  } else {
    info.street = 'Levantamento na Loja (All-Shop)';
    info.city = STORE_ADDRESS.city;
    info.zip = STORE_ADDRESS.zip;
    info.doorNumber = '-';
  }

  return info;
};

const parseItems = (itemsInput: unknown): RequestedItem[] => {
  if (!Array.isArray(itemsInput) || itemsInput.length === 0 || itemsInput.length > 20) {
    throw new Error('O carrinho está vazio ou contém demasiados itens.');
  }

  const grouped = new Map<string, RequestedItem>();
  for (const item of itemsInput) {
    const productId = Number((item as any)?.productId);
    const quantity = asPositiveInt((item as any)?.quantity, 20);
    const selectedVariant = String((item as any)?.selectedVariant || '').trim().slice(0, 120);
    const variantKey = normaliseVariant(selectedVariant);
    if (!Number.isInteger(productId) || productId <= 0 || !quantity || quantity < 1) {
      throw new Error('Um item do carrinho é inválido. Atualize a página e tente novamente.');
    }

    const key = `${productId}|${variantKey}`;
    const previous = grouped.get(key);
    const nextQuantity = (previous?.quantity || 0) + quantity;
    if (nextQuantity > 20) throw new Error('A quantidade máxima por produto é 20 unidades.');
    grouped.set(key, { productId, selectedVariant, variantKey, quantity: nextQuantity });
  }
  return [...grouped.values()];
};

export function createFinalizeOrderHandler(firestore = db, identify = getRequestIdentity, notify = notifyAdminsOfNewOrder, notifyTelegram = notifyTelegramOfRecordedOrder) {
return async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  if (!firestore) return res.status(503).json({ error: 'O checkout está temporariamente indisponível. Tente novamente dentro de momentos.' });

  try {
    const orderId = validateOrderId(req.body?.idempotencyKey ?? req.body?.order?.id);
    if (!orderId) return res.status(400).json({ error: 'Número de encomenda inválido. Volte ao carrinho e tente novamente.' });

    const identity = await identify(req, req.body?.guestToken);
    const requestedItems = parseItems(req.body?.items);
    const shippingInfo = validateShippingInfo(req.body?.shippingInfo ?? req.body?.order?.shippingInfo);

    const result = await firestore.runTransaction(async (transaction) => {
      const orderRef = firestore.collection('orders').doc(orderId);
      const existingOrder = await transaction.get(orderRef);
      let existingDraft: Record<string, any> | null = null;
      if (existingOrder.exists) {
        const existing = existingOrder.data() || {};
        const isDraftAwaitingConfirmation = existing.awaitingCustomerConfirmation === true && existing.status === 'A confirmar';
        if (isDraftAwaitingConfirmation) {
          const belongsToCurrentOwner = existing.userId
            ? existing.userId === identity.userId
            : existing.ownerKey === identity.ownerKey;
          if (!belongsToCurrentOwner) {
            throw new Error('Este pedido pertence a outra sessão. Volte ao carrinho e tente novamente.');
          }
          existingDraft = existing;
        } else {
          // Only the original customer/session can retrieve an idempotent result.
          // Legacy anonymous orders without a provable owner must not be exposed.
          const belongsToCurrentOwner = existing.userId
            ? existing.userId === identity.userId
            : typeof existing.ownerKey === 'string' && existing.ownerKey === identity.ownerKey;
          if (!belongsToCurrentOwner) {
            throw new Error('Este número de encomenda já está em utilização. Volte ao carrinho e tente novamente.');
          }
          const { ownerKey: _ownerKey, ...safeOrder } = existing;
          return { order: { id: orderId, ...safeOrder }, alreadyFinalized: true };
        }
      }

      // A server-owned snapshot proves checkout provenance, not payment or delivery.
      // Never recreate one for an existing legacy order or reuse a finalized reference.
      const receiptRef = firestore.collection('loyalty_checkout_receipts_v1').doc(orderId);
      const existingReceipt = await transaction.get(receiptRef);
      if (existingReceipt.exists) throw new Error('Este número de encomenda já está em utilização. Volte ao carrinho e tente novamente.');

      const productContexts = new Map<number, any>();
      for (const productId of [...new Set(requestedItems.map((item) => item.productId))]) {
        const inventoryQuery = firestore.collection('products_inventory').where('publicProductId', '==', productId);
        const reservationsQuery = firestore.collection('stock_reservations').where('productId', '==', productId);
        const publicRef = firestore.collection('products_public').doc(String(productId));
        const [inventorySnapshot, reservationsSnapshot, publicSnapshot] = await Promise.all([
          transaction.get(inventoryQuery),
          transaction.get(reservationsQuery),
          transaction.get(publicRef),
        ]);
        if (inventorySnapshot.empty || !publicSnapshot.exists) {
          throw new Error('Um dos produtos deixou de estar disponível. Atualize o carrinho.');
        }
        const availabilityMode = normalizeProductAvailabilityMode(publicSnapshot.data() ?? {});
        if (availabilityMode === 'COMING_SOON') {
          throw new Error('Um dos produtos está marcado como “Em breve” e ainda não pode ser comprado.');
        }
        if (availabilityMode === 'OUT_OF_STOCK') {
          throw new Error('Um dos produtos está temporariamente marcado como esgotado.');
        }
        productContexts.set(productId, { inventorySnapshot, reservationsSnapshot, publicSnapshot, publicRef });
      }

      const now = Date.now();
      const canonicalItems: any[] = [];
      type SalePlan = { saleByBatch: Map<string, number>; remainingReservations: ReservationRecord[]; reservationIdsToDelete: string[] };
      const salePlans = new Map<number, SalePlan>();
      let subtotal = 0;
      let requestedFreebies = 0;

      for (const requested of requestedItems) {
        const context = productContexts.get(requested.productId);
        const publicData = context.publicSnapshot.data() || {};
        const matchingBatches = getMatchingBatches(context.inventorySnapshot.docs, requested.variantKey);
        if (matchingBatches.length === 0) throw new Error('A variação selecionada já não está disponível.');

        const activeReservations = context.reservationsSnapshot.docs
          .map(toReservationRecord)
          .filter((record: ReservationRecord | null): record is ReservationRecord => !!record && record.expiresAtMs > now);
        const ownReservationId = makeReservationId(identity.ownerKey, requested.productId, requested.variantKey);
        const ownReservation = activeReservations.find((reservation: ReservationRecord) => reservation.id === ownReservationId);
        const otherReservations = activeReservations.filter((reservation: ReservationRecord) => reservation.id !== ownReservationId);

        const physical = matchingBatches.reduce((sum: number, batch: any) => sum + getBatchPhysical(batch.data()).available, 0);
        const reservedByOthers = otherReservations
          .filter((reservation: ReservationRecord) => reservation.variantKey === requested.variantKey || (!reservation.variantKey && !!requested.variantKey))
          .reduce((sum: number, reservation: ReservationRecord) => sum + reservation.quantity, 0);
        const ownReservedQuantity = ownReservation?.quantity || 0;
        if (physical - reservedByOthers < requested.quantity) {
          throw new Error(`Já não existe stock suficiente para “${publicData.name || 'este produto'}”.`);
        }
        if (ownReservedQuantity > 0 && ownReservedQuantity < requested.quantity && physical - reservedByOthers < requested.quantity) {
          throw new Error(`A reserva de “${publicData.name || 'este produto'}” expirou. Atualize o carrinho.`);
        }

        const variant = Array.isArray(publicData.variants)
          ? publicData.variants.find((item: any) => normaliseVariant(item?.name) === requested.variantKey)
          : null;
        if (requested.variantKey && !variant && getMatchingBatches(context.inventorySnapshot.docs, requested.variantKey).length === 0) {
          throw new Error('A variação selecionada deixou de existir. Atualize o carrinho.');
        }

        const isFreebie = publicData.isFreebie === true;
        const unitPrice = isFreebie
          ? 0
          : Number(variant?.price ?? ((publicData.promoEndsAt && new Date(publicData.promoEndsAt).getTime() <= Date.now() && publicData.originalPrice) ? publicData.originalPrice : publicData.price));
        if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error('O preço de um produto é inválido. Atualize a página.');
        if (publicData.maxQuantityPerOrder && requested.quantity > Number(publicData.maxQuantityPerOrder)) {
          throw new Error(`Só pode comprar até ${publicData.maxQuantityPerOrder} unidade(s) de “${publicData.name || 'este produto'}”.`);
        }

        if (isFreebie) requestedFreebies += requested.quantity;
        subtotal += unitPrice * requested.quantity;
        const fixedColor = !requested.selectedVariant ? fixedFilamentColor(publicData) : '';
        canonicalItems.push({
          productId: requested.productId,
          name: String(publicData.name || 'Produto'),
          price: roundMoney(unitPrice),
          image: variant?.image || publicData.image || '',
          description: typeof publicData.description === 'string' ? publicData.description : '',
          quantity: requested.quantity,
          selectedVariant: requested.selectedVariant,
          ...(variant?.displayName ? { selectedVariantLabel: variantLabel(variant) } : {}),
          ...(fixedColor ? { color: fixedColor } : {}),
          addedAt: new Date().toISOString(),
        });

        const previousPlan: SalePlan = salePlans.get(requested.productId) || { saleByBatch: new Map<string, number>(), remainingReservations: activeReservations, reservationIdsToDelete: [] as string[] };
        previousPlan.reservationIdsToDelete.push(ownReservationId);
        previousPlan.remainingReservations = previousPlan.remainingReservations.filter((reservation: ReservationRecord) => reservation.id !== ownReservationId);

        const reservationSummary = new Map<string, number>();
        // Existing reservations not belonging to this finalization are used below before allocating stock for the sale.
        for (const batch of context.inventorySnapshot.docs) reservationSummary.set(batch.id, 0);
        const allocationForOthers = allocateReservationSummaries(context.inventorySnapshot.docs, previousPlan.remainingReservations);
        for (const [batchId, qty] of allocationForOthers) reservationSummary.set(batchId, qty);

        let remainingToSell = requested.quantity;
        for (const batch of matchingBatches) {
          if (remainingToSell <= 0) break;
          const alreadyPlanned = previousPlan.saleByBatch.get(batch.id) || 0;
          const availableInBatch = Math.max(0, getBatchPhysical(batch.data()).available - (reservationSummary.get(batch.id) || 0) - alreadyPlanned);
          const take = Math.min(remainingToSell, availableInBatch);
          if (take > 0) {
            previousPlan.saleByBatch.set(batch.id, alreadyPlanned + take);
            remainingToSell -= take;
          }
        }
        if (remainingToSell > 0) throw new Error(`Já não existe stock suficiente para “${publicData.name || 'este produto'}”.`);
        salePlans.set(requested.productId, previousPlan);
      }

      let freebieUpdate: { ref: any; quota: number } | undefined;
      if (requestedFreebies > 0) {
        if (!identity.userId) throw new Error('As ofertas estão disponíveis apenas para clientes com sessão iniciada.');
        const freebieUserRef = firestore.collection('users').doc(identity.userId);
        const userSnapshot = await transaction.get(freebieUserRef);
        if (!userSnapshot.exists || Number(userSnapshot.data()?.freebieQuota || 0) < requestedFreebies) {
          throw new Error('Não tem ofertas disponíveis para adicionar a esta encomenda.');
        }
        freebieUpdate = { ref: freebieUserRef, quota: Number(userSnapshot.data()?.freebieQuota || 0) - requestedFreebies };
      }

      const loyalty = await prepareLoyaltyCheckout(firestore,transaction,identity.userId,req.body?.order?.allCoinsUsedCents,req.body?.order?.referralCode,Math.round(subtotal*100),!!req.body?.order?.couponCode,now,orderId);
      let couponUse: {id:string;campaign:boolean;points:number}|null=null;
      let discountValue = loyalty.coins/100;
      let couponCode: string | undefined;
      const requestedCouponCode = String(req.body?.order?.couponCode || '').trim().toUpperCase();
      if (requestedCouponCode) {
        const couponQuery = firestore.collection('coupons').where('code', '==', requestedCouponCode).limit(1);
        const couponSnapshot = await transaction.get(couponQuery);
        if (couponSnapshot.empty) throw new Error('O cupão deixou de ser válido.');
        const couponDoc = couponSnapshot.docs[0];
        const coupon = couponDoc.data();
        if (!couponAvailable(coupon)) throw new Error('O cupão já não está disponível.');
        if (!couponHolderAllowed(coupon, identity.userId)) throw new Error('Este cupão é exclusivo de outro cliente.');
        if (subtotal < Number(coupon.minPurchase || 0)) throw new Error('O valor mínimo do cupão deixou de ser atingido.');

        let campaignCheck: Awaited<ReturnType<typeof checkCampaign>> = null;
        if(coupon.loyaltyCampaign){
          if(!identity.userId)throw new Error('Esta campanha exige uma conta de cliente.');
          campaignCheck=await checkCampaign(firestore,couponDoc.id,coupon,identity.userId,transaction,now);
          if(!campaignCheck?.access)throw new Error('Esta campanha não está disponível para o teu escalão ou já atingiste o limite.');
        }
        const couponBase = !campaignCheck&&!coupon.validProductId ? subtotal : canonicalItems.filter(item=>(!coupon.validProductId||Number(item.productId)===Number(coupon.validProductId))&&(!campaignCheck||!excludedCampaignProduct(campaignCheck.campaign,productContexts.get(item.productId).publicSnapshot.data()||{}))).reduce((sum,item)=>sum+item.price*item.quantity,0);
        if(campaignCheck&&couponBase<Number(coupon.minPurchase||0))throw new Error('O valor mínimo de artigos elegíveis da campanha deixou de ser atingido.');
        if ((coupon.validProductId||campaignCheck) && couponBase <= 0) throw new Error('O cupão não se aplica aos produtos deste carrinho.');
        discountValue = coupon.type === 'PERCENTAGE' ? couponBase * (Number(coupon.value || 0) / 100) : Number(coupon.value || 0);
        if (coupon.maxDiscount) discountValue = Math.min(discountValue, Number(coupon.maxDiscount));
        discountValue = roundMoney(Math.max(0, Math.min(discountValue, couponBase)));
        couponCode = requestedCouponCode;
        const nextUsageCount = Number(coupon.usageCount || 0) + 1;
        const limit = couponUsageLimit(coupon);
        const campaignPoints=campaignCheck?.campaign.pointsCost||0;
        if(campaignPoints){
          const ref=firestore.collection('users').doc(identity.userId!);
          const snapshot=await transaction.get(ref);
          if(!snapshot.exists||Number(snapshot.data()?.loyaltyPoints||0)<campaignPoints)throw new Error('AllPoints insuficientes para esta recompensa.');
          transaction.update(ref,{loyaltyPoints:FieldValue.increment(-campaignPoints),pointsHistory:FieldValue.arrayUnion({id:'campaign-'+orderId,date:new Date(now).toISOString(),amount:-campaignPoints,reason:'Recompensa '+coupon.code})});
        }
        couponUse={id:couponDoc.id,campaign:!!campaignCheck,points:campaignPoints};
        if(campaignCheck)transaction.set(campaignCheck.usage,{count:campaignCheck.used+1},{merge:true});
        transaction.update(couponDoc.ref, {
          usageCount: nextUsageCount,
          ...(limit !== undefined && nextUsageCount >= limit ? { isActive: false, ...(loyaltyWritesEnabled()&&now>=LOYALTY_2027_START?{loyaltyAutoExhausted:true}:{}) } : {}),
        });
      }

      loyalty.apply();
      const shippingCost = calculateShippingCost({
        subtotal: roundMoney(subtotal - discountValue),
        deliveryMethod: shippingInfo.deliveryMethod,
        paymentMethod: shippingInfo.paymentMethod,
        isAuthenticated: Boolean(identity.userId),
      });
      const total = roundMoney(subtotal - discountValue + shippingCost);
      if (freebieUpdate) transaction.update(freebieUpdate.ref, { freebieQuota: freebieUpdate.quota });
      const orderHolds = orderQuantityHolds(orderId, canonicalItems);

      for (const [productId, plan] of salePlans.entries()) {
        const context = productContexts.get(productId);
        // The allocation above validates capacity only. No physical unit is picked here.
        for (const hold of orderHolds.filter(h => h.productId === productId)) {
          transaction.set(firestore.collection('stock_reservations').doc(hold.id), { ...hold, createdAt: FieldValue.serverTimestamp() });
          plan.remainingReservations.push(toReservationRecord({ id: hold.id, data: () => hold } as any)!);
        }
        for (const reservationId of [...new Set(plan.reservationIdsToDelete)]) {
          const reservationRef = firestore.collection('stock_reservations').doc(reservationId);
          transaction.delete(reservationRef);
        }
        syncInventoryReservedSummary(transaction, context.inventorySnapshot.docs, plan.remainingReservations);
        syncPublicProductStock(transaction, context.publicSnapshot, context.publicRef, context.inventorySnapshot.docs, plan.remainingReservations);
      }

      const responseOrder = {
        id: orderId,
        date: existingDraft?.date || new Date().toISOString(),
        total,
        subtotal: roundMoney(subtotal - discountValue),
        shippingCost,
        status: 'Processamento',
        statusHistory: [
          ...(Array.isArray(existingDraft?.statusHistory) ? existingDraft.statusHistory : []),
          { status: 'Processamento', date: new Date().toISOString(), notes: 'Pedido confirmado pelo cliente.' },
        ],
        items: canonicalItems,
        userId: identity.userId,
        shippingInfo,
        stockDeducted: false,
        stockReservationMode: QUANTITY_RESERVATION_MODE,
        storeShippingCost: 5.4,
        ...(discountValue > 0 ? { discountValue } : {}),
        ...(couponCode ? { couponCode } : {}),
        ...(loyalty.coins ? {allCoinsUsedCents:loyalty.coins} : {}),
        schemaVersion: 2,
      };
      transaction.set(orderRef, {
        ...responseOrder,
        ownerKey: identity.ownerKey,
        createdAt: existingDraft?.createdAt ?? FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(receiptRef, {
        version: 1,
        ...(loyaltyWritesEnabled()&&now>=LOYALTY_2027_START?{loyaltyVersion:2,eligibility:loyalty.eligibility,coinsUsedCents:loyalty.coins,couponUse}:{}),
        orderId,
        userId: identity.userId || null,
        recordedAt: FieldValue.serverTimestamp(),
        productsCents: Math.round(responseOrder.subtotal * 100),
        shippingCents: Math.round(shippingCost * 100),
        totalCents: Math.round(total * 100),
        discountCents: Math.round(discountValue * 100),
        deliveryMethod: shippingInfo.deliveryMethod,
        items: canonicalItems.map(item => ({
          productId: item.productId, selectedVariant: item.selectedVariant,
          quantity: item.quantity, unitPriceCents: Math.round(item.price * 100),
        })),
      });
      transaction.set(firestore.collection('admin_audit_log').doc(), adminAuditEntry({
        action: 'checkout_order_confirmed',
        actor: { uid: identity.userId, kind: 'CLIENT' },
        target: { type: 'Encomenda', id: orderId, label: `#${orderId}` },
        before: existingDraft,
        after: responseOrder,
        summary: 'Encomenda confirmada. Quantidade reservada; S/N por escolher na preparação.',
      }));
      return { order: responseOrder, alreadyFinalized: false };
    });

    if (!result.alreadyFinalized) {
      const [push, telegram] = await Promise.allSettled([
        Promise.resolve().then(() => notify(firestore, result.order)),
        Promise.resolve().then(() => notifyTelegram(result.order)),
      ]);
      if (push.status === 'rejected') console.warn('[new-order-push] A encomenda foi guardada, mas o aviso aos administradores falhou.');
      if (telegram.status === 'rejected') console.warn('[order-telegram] A encomenda foi guardada, mas o aviso Telegram falhou.');
    }

    return res.status(200).json({ success: true, ...result });
  } catch (error: any) {
    const message = String(error?.message || 'Não foi possível concluir a encomenda.');
    console.error('[finalize-order]', error);
    const conflict = /stock|cupão|ofertas|número de encomenda/i.test(message);
    return res.status(conflict ? 409 : 400).json({ error: message });
  }
}
}
export default createFinalizeOrderHandler();
