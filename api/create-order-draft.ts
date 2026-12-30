import { prepareRegisteredSaleProof } from '../src/server/loyaltyWallet.js';
import { STORE_ADDRESS } from '../storeAddress.js';
import type { Request, Response } from 'express';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { db } from '../services/firebase-admin.js';
import { getRequestIdentity } from '../services/server/request-identity.js';
import { asPositiveInt, normaliseEmail, normaliseVariant } from '../services/server/stock-utils.js';
import { notifyAdminsOfNewOrder } from '../services/server/admin-push.js';
import { notifyTelegramOfConfirmedPreorder } from '../services/server/preorder-telegram.js';
import { projectPublicStock } from '../src/server/stockProjection.js';
import { adminAuditEntry } from '../src/server/adminAudit.js';
import { preorderMessageConfirmation } from '../src/server/preorderConfirmation.js';
import { calculateShippingCost, isMainlandPostalCode, MAINLAND_ONLY_MESSAGE } from '../src/domain/shipping.js';

type DraftItem = {
  productId: number;
  name: string;
  price: number;
  quantity: number;
  selectedVariant: string;
  image: string;
};

const cleanOrderId = (value: unknown) => String(value || '').trim().replace(/^#+/, '');
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

const validateOrderId = (value: unknown): string | null => {
  const id = cleanOrderId(value);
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

  if (!info.name || !info.email || !info.phone) throw new Error('Preencha nome, email e telemóvel para enviar o pedido.');
  if (info.deliveryMethod === 'Shipping') {
    for (const key of ['street', 'doorNumber', 'zip', 'city']) {
      info[key] = String(info[key] || '').trim().slice(0, 160);
      if (!info[key]) throw new Error('Preencha a morada completa para envio.');
    }
    if (!isMainlandPostalCode(info.zip)) throw new Error(MAINLAND_ONLY_MESSAGE + ' Introduza um código postal continental válido.');
  } else {
    info.street = 'Levantamento na Loja (All-Shop)';
    info.city = STORE_ADDRESS.city;
    info.zip = STORE_ADDRESS.zip;
    info.doorNumber = '-';
  }

  return info;
};

const parseItems = (itemsInput: unknown): DraftItem[] => {
  if (!Array.isArray(itemsInput) || itemsInput.length === 0 || itemsInput.length > 20) {
    throw new Error('O carrinho está vazio ou contém demasiados itens.');
  }

  const grouped = new Map<string, DraftItem>();
  for (const item of itemsInput) {
    const productId = Number((item as any)?.productId);
    const quantity = asPositiveInt((item as any)?.quantity, 20);
    const selectedVariant = String((item as any)?.selectedVariant || '').trim().slice(0, 120);
    if (!Number.isInteger(productId) || productId <= 0 || !quantity || quantity < 1) {
      throw new Error('Um artigo do carrinho é inválido. Atualize a página e tente novamente.');
    }

    const key = `${productId}|${normaliseVariant(selectedVariant)}`;
    const existing = grouped.get(key);
    const nextQuantity = (existing?.quantity || 0) + quantity;
    if (nextQuantity > 20) throw new Error('A quantidade máxima por produto é 20 unidades.');

    const price = Number((item as any)?.price);
    grouped.set(key, {
      productId,
      name: String((item as any)?.name || 'Produto').trim().slice(0, 240) || 'Produto',
      price: Number.isFinite(price) && price >= 0 && price <= 100000 ? roundMoney(price) : 0,
      quantity: nextQuantity,
      selectedVariant,
      image: String((item as any)?.image || '').trim().slice(0, 2000),
    });
  }
  return [...grouped.values()];
};

type PreorderConfig = {
  enabled?: unknown;
  capacity?: unknown;
  reservedQuantity?: unknown;
  variantCapacities?: unknown;
  reservedByVariant?: unknown;
  estimatedDispatchDate?: unknown;
  paymentDeadlineHours?: unknown;
  note?: unknown;
};

const preorderDate = (value: unknown) => {
  const date = String(value ?? '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
};

// A pré-reserva usa a mesma fonte de verdade das reservas temporárias do
// carrinho. A diferença é que esta só é libertada quando a pré-reserva é
// cancelada, expira por falta de sinal ou é entregue.
const preorderReservationId = (orderId: string) => `preorder_${orderId}`;
const PREORDER_RESERVATION_END = new Date('2099-12-31T23:59:59.999Z');

const preorderNumberMap = (value: unknown) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {} as Record<string, number>;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>)
    .map(([key, quantity]) => [normaliseVariant(key), Math.max(0, Math.floor(Number(quantity) || 0))] as const)
    .filter(([key, quantity]) => Boolean(key) && quantity > 0));
};

const preorderMapTotal = (value: Record<string, number>) => Object.values(value).reduce((total, quantity) => total + quantity, 0);

const preorderOffer = (product: Record<string, unknown>) => {
  const source = product.preorder && typeof product.preorder === 'object' && !Array.isArray(product.preorder)
    ? product.preorder as PreorderConfig
    : null;
  if (!source?.enabled) return null;
  const variantCapacities = preorderNumberMap(source.variantCapacities);
  const reservedByVariant = preorderNumberMap(source.reservedByVariant);
  const hasVariantCapacities = Object.keys(variantCapacities).length > 0;
  const capacity = hasVariantCapacities ? preorderMapTotal(variantCapacities) : Math.max(0, Math.floor(Number(source.capacity) || 0));
  const reservedQuantity = Math.max(0, Math.floor(Number(source.reservedQuantity) || 0));
  const estimatedDispatchDate = preorderDate(source.estimatedDispatchDate);
  if (!capacity || !estimatedDispatchDate) return null;
  return {
    source,
    capacity,
    reservedQuantity,
    variantCapacities,
    reservedByVariant,
    hasVariantCapacities,
    estimatedDispatchDate,
    paymentDeadlineHours: Math.min(72, Math.max(2, Math.floor(Number(source.paymentDeadlineHours) || 48))),
  };
};

type PreorderEditItem = { productId: number; selectedVariant: string; quantity: number };

const parsePreorderEditItems = (value: unknown): PreorderEditItem[] => {
  if (!Array.isArray(value) || !value.length || value.length > 10) throw new Error('A pré-reserva deve ter entre 1 e 10 artigos.');
  const grouped = new Map<string, PreorderEditItem>();
  for (const raw of value) {
    const productId = Number((raw as any)?.productId);
    const selectedVariant = String((raw as any)?.selectedVariant ?? '').trim().slice(0, 120);
    const quantity = asPositiveInt((raw as any)?.quantity, 10);
    if (!Number.isInteger(productId) || productId <= 0 || !quantity) throw new Error('Existe um artigo inválido na pré-reserva.');
    const key = `${productId}|${normaliseVariant(selectedVariant)}`;
    const nextQuantity = Number(grouped.get(key)?.quantity ?? 0) + quantity;
    if (nextQuantity > 10) throw new Error('Só pode pré-reservar até 10 unidades da mesma versão.');
    grouped.set(key, { productId, selectedVariant, quantity: nextQuantity });
  }
  return [...grouped.values()];
};

const lineReservationId = (orderId: string, line: PreorderEditItem, index: number) =>
  `preorder_${orderId}_${index}_${line.productId}`;

const reservationMillis = (value: unknown) => {
  if (value && typeof (value as any).toMillis === 'function') return Number((value as any).toMillis());
  if (value && typeof (value as any).seconds === 'number') return Number((value as any).seconds) * 1000;
  const parsed = new Date(String(value ?? '')).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

/** The customer may change articles only while no deposit has been registered. */
export const editPreorder = async (firestore: NonNullable<typeof db>, req: Request, notify = notifyPreorder) => {
  const orderId = validateOrderId(req.body?.orderId);
  if (!orderId) throw new Error('Referência da pré-reserva inválida.');
  const requested = parsePreorderEditItems(req.body?.items);
  const identity = await getRequestIdentity(req, req.body?.guestToken);
  const now = new Date();

  const result = await firestore.runTransaction(async (transaction) => {
    const orderRef = firestore.collection('orders').doc(orderId);
    const orderSnapshot = await transaction.get(orderRef);
    const order = orderSnapshot.data() ?? null;
    const belongs = order?.userId ? order.userId === identity.userId : order?.ownerKey === identity.ownerKey;
    if (!orderSnapshot.exists || !order || !belongs || order.preorder?.kind !== 'PREORDER') {
      throw new Error('Pré-reserva não encontrada nesta sessão.');
    }
    if (order.preorder.status !== 'DEPOSIT_PENDING' || order.preorder.capacityHeld !== true) {
      throw new Error('Os artigos só podem ser alterados antes de o sinal ser registado.');
    }
    if (new Date(String(order.preorder.depositDeadlineAt ?? '')).getTime() <= now.getTime()) {
      throw new Error('O prazo desta pré-reserva terminou. Contacte a All-Shop para confirmar novas vagas.');
    }
    const currentSelection = Array.isArray(order.items) ? order.items
      .filter((item: any) => item && typeof item === 'object')
      .map((item: any) => ({ productId: Number(item.productId), selectedVariant: String(item.selectedVariant ?? ''), quantity: Number(item.quantity) })) : [];
    const selectionKey = (line: PreorderEditItem) => `${line.productId}|${normaliseVariant(line.selectedVariant)}|${line.quantity}`;
    if (currentSelection.length === requested.length && currentSelection.map(selectionKey).sort().join(',') === requested.map(selectionKey).sort().join(',')) {
      return { order: { ...order, id: orderId }, changed: false };
    }

    const productIds = [...new Set([
      ...requested.map((line) => line.productId),
      ...(Array.isArray(order.items) ? order.items.map((item: any) => Number(item?.productId)).filter((id: number) => Number.isInteger(id) && id > 0) : []),
    ])];
    const contexts = await Promise.all(productIds.map(async (productId) => {
      const productRef = firestore.collection('products_public').doc(String(productId));
      const [productSnapshot, inventorySnapshot, reservationsSnapshot] = await Promise.all([
        transaction.get(productRef),
        transaction.get(firestore.collection('products_inventory').where('publicProductId', '==', productId)),
        transaction.get(firestore.collection('stock_reservations').where('productId', '==', productId)),
      ]);
      return { productId, productRef, productSnapshot, inventorySnapshot, reservationsSnapshot };
    }));
    const byProduct = new Map(contexts.map((context) => [context.productId, context]));

    const canonicalItems = requested.map((line) => {
      const context = byProduct.get(line.productId)!;
      if (!context.productSnapshot.exists) throw new Error('Um dos produtos já não existe no catálogo.');
      const product = context.productSnapshot.data() ?? {};
      if (product.isPrivate === true) throw new Error('Um dos produtos já não está disponível para pré-reserva.');
      const offer = preorderOffer(product);
      if (!offer) throw new Error(`A pré-reserva de “${String(product.name ?? 'Produto')}” já não está ativa.`);
      const variant = Array.isArray(product.variants)
        ? product.variants.find((item: any) => normaliseVariant(item?.name) === normaliseVariant(line.selectedVariant))
        : undefined;
      if (Array.isArray(product.variants) && product.variants.length > 0 && !variant) throw new Error(`Escolha uma versão válida de “${String(product.name ?? 'Produto')}”.`);
      if (product.maxQuantityPerOrder && line.quantity > Number(product.maxQuantityPerOrder)) throw new Error(`Só pode pré-reservar até ${product.maxQuantityPerOrder} unidade(s) de “${String(product.name ?? 'Produto')}”.`);

      const otherReservations = context.reservationsSnapshot.docs
        .map((document: any) => ({ id: document.id, ...document.data() }))
        .filter((reservation: any) => reservation.orderId !== orderId && reservation.ownerKey !== `preorder:${orderId}` && reservationMillis(reservation.expiresAt) > now.getTime() && reservation.kind === 'PREORDER');
      const variantKey = normaliseVariant(line.selectedVariant);
      const occupied = otherReservations
        .filter((reservation: any) => !offer.hasVariantCapacities || normaliseVariant(reservation.variantName ?? reservation.variantKey) === variantKey)
        .reduce((sum: number, reservation: any) => sum + Math.max(0, Number(reservation.quantity ?? 0)), 0);
      const capacity = offer.hasVariantCapacities ? Number(offer.variantCapacities[variantKey] ?? 0) : offer.capacity;
      if (!capacity || occupied + line.quantity > capacity) {
        const available = Math.max(0, capacity - occupied);
        throw new Error(`Não existem vagas suficientes para “${String(product.name ?? 'Produto')}”${line.selectedVariant ? ` · ${line.selectedVariant}` : ''}. Restam ${available}.`);
      }
      const existingItem = Array.isArray(order.items) ? order.items.find((item: any) => Number(item?.productId) === line.productId && normaliseVariant(item?.selectedVariant) === variantKey) : null;
      const unitPrice = Number(existingItem?.price ?? variant?.price ?? product.price);
      if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error('Um dos produtos não tem um preço válido.');
      return {
        productId: line.productId,
        name: String(product.name ?? 'Produto').trim().slice(0, 250) || 'Produto',
        price: roundMoney(unitPrice),
        image: String(variant?.image ?? product.image ?? '').trim().slice(0, 1000),
        description: String(variant?.description ?? product.description ?? '').trim().slice(0, 5000),
        quantity: line.quantity,
        selectedVariant: line.selectedVariant,
        addedAt: now.toISOString(),
        estimatedDispatchDate: offer.estimatedDispatchDate,
      };
    });

    const subtotal = roundMoney(canonicalItems.reduce((sum, item) => sum + item.price * item.quantity, 0));
    const shippingCost = calculateShippingCost({
      subtotal,
      deliveryMethod: order.shippingInfo?.deliveryMethod,
      paymentMethod: order.shippingInfo?.paymentMethod,
      isAuthenticated: Boolean(identity.userId),
    });
    const total = roundMoney(subtotal + shippingCost);
    const depositDue = roundMoney(total * 0.5);
    const lines = canonicalItems.map((item) => ({ productId: item.productId, variantName: item.selectedVariant || null, quantity: item.quantity, estimatedDispatchDate: item.estimatedDispatchDate }));
    const latestDispatchDate = lines.map((line) => line.estimatedDispatchDate ?? '').sort().at(-1) ?? '';
    const newReservations = requested.map((line, index) => ({
      id: lineReservationId(orderId, line, index), productId: line.productId, variantName: line.selectedVariant || null,
      variantKey: normaliseVariant(line.selectedVariant), quantity: line.quantity, ownerKey: `preorder:${orderId}`,
      userId: identity.userId, orderId, kind: 'PREORDER', expiresAt: Timestamp.fromDate(PREORDER_RESERVATION_END),
    }));

    for (const context of contexts) {
      const product = context.productSnapshot.data() ?? {};
      const existing = context.reservationsSnapshot.docs.map((document: any) => ({ id: document.id, ...document.data() }));
      const withoutCurrent = existing.filter((reservation: any) => reservation.orderId !== orderId && reservation.ownerKey !== `preorder:${orderId}` && reservation.id !== preorderReservationId(orderId));
      const forProduct = newReservations.filter((reservation) => reservation.productId === context.productId);
      const projectedReservations = [...withoutCurrent, ...forProduct];
      const preorderReservations = projectedReservations.filter((reservation: any) => reservation.kind === 'PREORDER' && reservationMillis(reservation.expiresAt) > now.getTime());
      const reservedByVariant: Record<string, number> = {};
      for (const reservation of preorderReservations) {
        const key = normaliseVariant(reservation.variantName ?? reservation.variantKey);
        if (key) reservedByVariant[key] = (reservedByVariant[key] ?? 0) + Math.max(0, Number(reservation.quantity ?? 0));
      }
      const lots = context.inventorySnapshot.docs.map((document: any) => ({ id: document.id, ...document.data() }));
      transaction.update(context.productRef, {
        ...projectPublicStock(context.productId, product, lots, projectedReservations),
        preorder: { ...(product.preorder ?? {}), reservedQuantity: preorderReservations.reduce((sum: number, reservation: any) => sum + Math.max(0, Number(reservation.quantity ?? 0)), 0), reservedByVariant },
        stockUpdatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      for (const reservation of existing.filter((item: any) => item.orderId === orderId || item.ownerKey === `preorder:${orderId}` || item.id === preorderReservationId(orderId))) {
        transaction.delete(firestore.collection('stock_reservations').doc(reservation.id));
      }
      for (const reservation of forProduct) {
        const { id, ...data } = reservation;
        transaction.set(firestore.collection('stock_reservations').doc(id), { ...data, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      }
    }

    const updatedPreorder = {
      ...order.preorder, productId: lines[0].productId, variantName: lines[0].variantName ?? null,
      quantity: lines.reduce((sum, line) => sum + line.quantity, 0), lines, productIds: [...new Set(lines.map((line) => line.productId))],
      depositDue, balanceDue: roundMoney(total - depositDue), estimatedDispatchDate: latestDispatchDate,
      messagePending: true, messagePlatform: null, messageConfirmedAt: null, editedAt: now.toISOString(),
    };
    const update = {
      items: canonicalItems.map(({ estimatedDispatchDate: _date, ...item }) => item), subtotal, shippingCost, total,
      status: 'A confirmar', preorder: updatedPreorder, updatedAt: FieldValue.serverTimestamp(),
      statusHistory: FieldValue.arrayUnion({ status: 'A confirmar', date: now.toISOString(), notes: 'Artigos da pré-reserva alterados pelo cliente; a mensagem atualizada precisa de nova confirmação.' }),
    };
    transaction.update(orderRef, update);
    transaction.set(firestore.collection('admin_audit_log').doc(), adminAuditEntry({
      action: 'edit_preorder', actor: { uid: identity.userId, kind: 'CLIENT' }, target: { type: 'Pré-reserva', id: orderId, label: `#${orderId}` },
      before: order, after: { ...order, ...update, statusHistory: order.statusHistory }, summary: 'Artigos da pré-reserva alterados antes do sinal.',
      details: { items: lines },
    }));
    return { order: { ...order, ...update, statusHistory: [...(Array.isArray(order.statusHistory) ? order.statusHistory : []), { status: 'A confirmar', date: now.toISOString(), notes: 'Artigos da pré-reserva alterados pelo cliente; a mensagem atualizada precisa de nova confirmação.' }], id: orderId }, changed: true };
  });
  if (result.changed) await notify(firestore, result.order);
  return result;
};

/** Cancels an unpaid preorder owned by the current customer and releases every held slot. */
export const cancelCustomerPreorder = async (firestore: NonNullable<typeof db>, req: Request) => {
  const orderId = validateOrderId(req.body?.orderId);
  if (!orderId) throw new Error('Referência da pré-reserva inválida.');
  const identity = await getRequestIdentity(req, req.body?.guestToken);
  const now = new Date();

  return firestore.runTransaction(async (transaction) => {
    const orderRef = firestore.collection('orders').doc(orderId);
    const orderSnapshot = await transaction.get(orderRef);
    const order = orderSnapshot.data() ?? null;
    const belongs = order?.userId ? order.userId === identity.userId : order?.ownerKey === identity.ownerKey;
    if (!orderSnapshot.exists || !order || !belongs || order.preorder?.kind !== 'PREORDER') {
      throw new Error('Pré-reserva não encontrada nesta sessão.');
    }
    if (order.preorder.status !== 'DEPOSIT_PENDING' || order.preorder.capacityHeld !== true) {
      throw new Error('Esta pré-reserva já não pode ser cancelada pelo cliente. Contacte a All-Shop.');
    }

    const rawLines = Array.isArray(order.preorder.lines) && order.preorder.lines.length
      ? order.preorder.lines
      : Array.isArray(order.items) ? order.items : [];
    const lines = rawLines.map((line: any) => ({
      productId: Number(line?.productId),
      variantName: String(line?.variantName ?? line?.selectedVariant ?? ''),
      quantity: Math.max(0, Math.floor(Number(line?.quantity) || 0)),
    })).filter((line: any) => Number.isInteger(line.productId) && line.productId > 0 && line.quantity > 0);
    const productIds: number[] = [...new Set<number>(lines.map((line: any) => Number(line.productId)))];
    const contexts = await Promise.all(productIds.map(async (productId) => {
      const productRef = firestore.collection('products_public').doc(String(productId));
      const [productSnapshot, inventorySnapshot, reservationsSnapshot] = await Promise.all([
        transaction.get(productRef),
        transaction.get(firestore.collection('products_inventory').where('publicProductId', '==', productId)),
        transaction.get(firestore.collection('stock_reservations').where('productId', '==', productId)),
      ]);
      return { productId, productRef, productSnapshot, inventorySnapshot, reservationsSnapshot };
    }));

    for (const context of contexts) {
      const reservations = context.reservationsSnapshot.docs.map((document: any) => ({ id: document.id, ...document.data() }));
      const remaining = reservations.filter((reservation: any) => reservation.orderId !== orderId && reservation.ownerKey !== `preorder:${orderId}` && reservation.id !== preorderReservationId(orderId));
      for (const reservation of reservations.filter((item: any) => item.orderId === orderId || item.ownerKey === `preorder:${orderId}` || item.id === preorderReservationId(orderId))) {
        transaction.delete(firestore.collection('stock_reservations').doc(reservation.id));
      }
      if (!context.productSnapshot.exists) continue;
      const product = context.productSnapshot.data() ?? {};
      const activePreorders = remaining.filter((reservation: any) => reservation.kind === 'PREORDER' && reservationMillis(reservation.expiresAt) > now.getTime());
      const reservedByVariant: Record<string, number> = {};
      for (const reservation of activePreorders) {
        const key = normaliseVariant(reservation.variantName ?? reservation.variantKey);
        if (key) reservedByVariant[key] = (reservedByVariant[key] ?? 0) + Math.max(0, Number(reservation.quantity ?? 0));
      }
      const lots = context.inventorySnapshot.docs.map((document: any) => ({ id: document.id, ...document.data() }));
      transaction.update(context.productRef, {
        ...projectPublicStock(context.productId, product, lots, remaining),
        preorder: { ...(product.preorder ?? {}), reservedQuantity: activePreorders.reduce((sum: number, reservation: any) => sum + Math.max(0, Number(reservation.quantity ?? 0)), 0), reservedByVariant },
        stockUpdatedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const cancelledPreorder = { ...order.preorder, status: 'CANCELLED', capacityHeld: false, capacityReleasedAt: now.toISOString(), messagePending: false };
    const history = { status: 'Cancelado', date: now.toISOString(), notes: 'Pré-reserva cancelada pelo cliente antes do pagamento do sinal.' };
    const update = { status: 'Cancelado', preorder: cancelledPreorder, updatedAt: FieldValue.serverTimestamp(), statusHistory: FieldValue.arrayUnion(history) };
    transaction.update(orderRef, update);
    transaction.set(firestore.collection('admin_audit_log').doc(), adminAuditEntry({
      action: 'cancel_preorder_customer', actor: { uid: identity.userId, kind: 'CLIENT' },
      target: { type: 'Pré-reserva', id: orderId, label: `#${orderId}` }, before: order,
      after: { ...order, ...update, statusHistory: [...(Array.isArray(order.statusHistory) ? order.statusHistory : []), history] },
      summary: 'Pré-reserva cancelada pelo cliente antes do sinal.', details: { releasedLines: lines },
    }));
    return { order: { ...order, ...update, statusHistory: [...(Array.isArray(order.statusHistory) ? order.statusHistory : []), history], id: orderId } };
  });
};

export const createPreorder = async (firestore: NonNullable<typeof db>, req: Request, notify = notifyPreorder) => {
  const orderId = validateOrderId(req.body?.idempotencyKey);
  if (!orderId) throw new Error('Não foi possível criar a referência da pré-reserva. Tente novamente.');
  if (req.body?.termsAccepted !== true) throw new Error('Confirme que leu as condições da pré-reserva.');
  const messagePlatform = req.body?.messagePlatform === 'TELEGRAM' ? 'TELEGRAM' : req.body?.messagePlatform === 'WHATSAPP' ? 'WHATSAPP' : null;
  // Old clients still create after the message step. New clients persist first,
  // before leaving for an external app; only an explicit confirmation completes it.
  const messageConfirmed = Boolean(messagePlatform && req.body?.messageConfirmedAt);
  const messageConfirmedAt = messageConfirmed ? new Date().toISOString() : null;
  const productId = Number(req.body?.productId);
  const quantity = asPositiveInt(req.body?.quantity, 10);
  const selectedVariant = String(req.body?.selectedVariant ?? '').trim().slice(0, 120);
  if (!Number.isInteger(productId) || productId <= 0 || !quantity) throw new Error('A pré-reserva contém dados inválidos. Atualize a página e tente novamente.');

  const identity = await getRequestIdentity(req, req.body?.guestToken);
  const shippingInfo = validateShippingInfo(req.body?.shippingInfo);
  const now = new Date();
  const result = await firestore.runTransaction(async (transaction) => {
    const orderRef = firestore.collection('orders').doc(orderId);
    const productRef = firestore.collection('products_public').doc(String(productId));
    const inventoryQuery = firestore.collection('products_inventory').where('publicProductId', '==', productId);
    const reservationsQuery = firestore.collection('stock_reservations').where('productId', '==', productId);
    const [existingSnapshot, productSnapshot, productOrders, inventorySnapshot, reservationsSnapshot] = await Promise.all([
      transaction.get(orderRef),
      transaction.get(productRef),
      transaction.get(firestore.collection('orders').where('preorder.productId', '==', productId)),
      transaction.get(inventoryQuery),
      transaction.get(reservationsQuery),
    ]);
    if (existingSnapshot.exists) {
      const existing = existingSnapshot.data() ?? {};
      const belongs = existing.userId ? existing.userId === identity.userId : existing.ownerKey === identity.ownerKey;
      if (!belongs) throw new Error('Esta referência já pertence a outra sessão. Tente novamente.');
      if (existing.preorder?.kind !== 'PREORDER') throw new Error('Esta referência já está em utilização por outra encomenda.');
      return { order: { id: orderId, ...existing }, alreadyExists: true };
    }
    if (!productSnapshot.exists) throw new Error('Este produto já não está disponível para pré-reserva.');
    const product = productSnapshot.data() ?? {};
    if (product.isPrivate === true) throw new Error('Este produto não está disponível para pré-reserva.');
    const offer = preorderOffer(product);
    if (!offer) throw new Error('A pré-reserva deste produto já não está ativa.');
    if (product.maxQuantityPerOrder && quantity > Number(product.maxQuantityPerOrder)) throw new Error(`Só pode pré-reservar até ${product.maxQuantityPerOrder} unidade(s) deste produto.`);

    const recordLoyaltyProof=await prepareRegisteredSaleProof(firestore,transaction,identity.userId,orderId,now.getTime(),'preorder');
    const releasedReservationIds = new Set<string>();
    for (const document of productOrders.docs) {
      const current = document.data() ?? {};
      const reservation = current.preorder && typeof current.preorder === 'object' ? current.preorder as Record<string, unknown> : {};
      const expired = reservation.status === 'DEPOSIT_PENDING' && reservation.capacityHeld === true && new Date(String(reservation.depositDeadlineAt ?? '')).getTime() <= now.getTime();
      if (expired) {
        transaction.update(document.ref, {
          status: 'Cancelado',
          preorder: { ...reservation, status: 'EXPIRED', capacityHeld: false, capacityReleasedAt: now.toISOString() },
          updatedAt: FieldValue.serverTimestamp(),
          statusHistory: FieldValue.arrayUnion({ status: 'Cancelado', date: now.toISOString(), notes: 'Pré-reserva expirada: o sinal não foi recebido dentro do prazo.' }),
        });
        transaction.delete(firestore.collection('stock_reservations').doc(preorderReservationId(document.id)));
        releasedReservationIds.add(preorderReservationId(document.id));
        continue;
      }
    }
    let activeReserved = 0;
    const activeReservedByVariant: Record<string, number> = {};
    for (const document of reservationsSnapshot.docs) {
      const reservation = document.data() ?? {};
      if (releasedReservationIds.has(document.id) || reservation.kind !== 'PREORDER' || reservationMillis(reservation.expiresAt) <= now.getTime()) continue;
      const held = Math.max(0, Math.floor(Number(reservation.quantity) || 0));
      activeReserved += held;
      const key = normaliseVariant(reservation.variantName ?? reservation.variantKey);
      if (key) activeReservedByVariant[key] = (activeReservedByVariant[key] ?? 0) + held;
    }

    const variant = Array.isArray(product.variants)
      ? product.variants.find((item: unknown) => normaliseVariant((item as Record<string, unknown>)?.name) === normaliseVariant(selectedVariant)) as Record<string, unknown> | undefined
      : undefined;
    if (Array.isArray(product.variants) && product.variants.length > 0 && !variant) throw new Error('Escolha uma versão válida do produto.');
    const variantKey = normaliseVariant(selectedVariant);
    if (offer.hasVariantCapacities) {
      const variantCapacity = Number(offer.variantCapacities[variantKey] ?? 0);
      const availableForVariant = Math.max(0, variantCapacity - Number(activeReservedByVariant[variantKey] ?? 0));
      if (!variantCapacity || quantity > availableForVariant) throw new Error(`Esta versão já não tem vagas suficientes. Restam ${availableForVariant} vaga${availableForVariant === 1 ? '' : 's'} para pré-reserva.`);
    } else if (activeReserved + quantity > offer.capacity) {
      throw new Error('As vagas desta pré-reserva já foram preenchidas. Pode pedir um aviso caso abram novas vagas.');
    }
    const unitPrice = Number(variant?.price ?? product.price);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error('O preço deste produto precisa de ser atualizado antes de aceitar pré-reservas.');
    const subtotal = roundMoney(unitPrice * quantity);
    const shippingCost = calculateShippingCost({
      subtotal,
      deliveryMethod: shippingInfo.deliveryMethod,
      paymentMethod: shippingInfo.paymentMethod,
      isAuthenticated: Boolean(identity.userId),
    });
    const total = roundMoney(subtotal + shippingCost);
    const depositDue = roundMoney(total * 0.5);
    const createdAt = now.toISOString();
    const order = {
      id: orderId,
      date: createdAt,
      total,
      subtotal,
      shippingCost,
      status: messageConfirmed ? 'Pendente' : 'A confirmar',
      statusHistory: [{ status: messageConfirmed ? 'Pendente' : 'A confirmar', date: createdAt, notes: messageConfirmed ? 'Envio da mensagem confirmado pelo cliente. Aguarda o sinal de 50%.' : 'Pré-reserva guardada antes de abrir a aplicação de mensagens. Aguarda confirmação do envio; nenhum pagamento registado.' }],
      items: [{ productId, name: String(product.name ?? 'Produto').trim().slice(0, 250) || 'Produto', price: roundMoney(unitPrice), image: String(variant?.image ?? product.image ?? '').trim().slice(0, 1000), description: String(variant?.description ?? product.description ?? '').trim().slice(0, 5000), quantity, selectedVariant, addedAt: createdAt }],
      userId: identity.userId,
      ownerKey: identity.ownerKey,
      shippingInfo,
      stockDeducted: false,
      storeShippingCost: 0,
      preorder: {
        kind: 'PREORDER', productId, variantName: selectedVariant || null, quantity,
        lines: [{ productId, variantName: selectedVariant || null, quantity, estimatedDispatchDate: offer.estimatedDispatchDate }],
        productIds: [productId],
        status: 'DEPOSIT_PENDING', capacityHeld: true, depositPercent: 50,
        depositDue, balanceDue: roundMoney(total - depositDue),
        depositDeadlineAt: new Date(now.getTime() + offer.paymentDeadlineHours * 60 * 60 * 1000).toISOString(),
        estimatedDispatchDate: offer.estimatedDispatchDate, termsAcceptedAt: createdAt,
        messagePlatform, messageConfirmedAt, messagePending: !messageConfirmed,
      },
      schemaVersion: 3,
    };
    const reservationRef = firestore.collection('stock_reservations').doc(preorderReservationId(orderId));
    const reservation = {
      productId,
      variantName: selectedVariant || null,
      variantKey: normaliseVariant(selectedVariant),
      quantity,
      ownerKey: `preorder:${orderId}`,
      userId: identity.userId,
      orderId,
      kind: 'PREORDER',
      expiresAt: Timestamp.fromDate(PREORDER_RESERVATION_END),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };
    const reservationsForProjection = [
      ...reservationsSnapshot.docs
        .filter((document) => !releasedReservationIds.has(document.id))
        .map((document) => ({ id: document.id, ...document.data() })),
      { id: reservationRef.id, ...reservation },
    ];
    const lotsForProjection = inventorySnapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
    transaction.update(productRef, {
      ...projectPublicStock(productId, product, lotsForProjection, reservationsForProjection),
      preorder: { ...offer.source, reservedQuantity: activeReserved + quantity, ...(offer.hasVariantCapacities ? { reservedByVariant: { ...activeReservedByVariant, [variantKey]: Number(activeReservedByVariant[variantKey] ?? 0) + quantity } } : {}), depositPercent: 50, paymentDeadlineHours: offer.paymentDeadlineHours },
      stockUpdatedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(reservationRef, reservation);
    recordLoyaltyProof();
    transaction.set(orderRef, { ...order, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    transaction.set(firestore.collection('admin_audit_log').doc(), adminAuditEntry({
      action: 'create_preorder',
      actor: { uid: identity.userId, kind: 'CLIENT' },
      target: { type: 'Pré-reserva', id: orderId, label: `#${orderId}` },
      before: null,
      after: order,
      summary: messageConfirmed ? 'Pré-reserva confirmada pelo cliente; aguarda o sinal de 50%.' : 'Pré-reserva iniciada; aguarda confirmação da mensagem.',
      details: { productId, quantity, selectedVariant: selectedVariant || 'Sem variante', messagePlatform, messageConfirmedAt },
    }));
    return { order, alreadyExists: false };
  });
  if (!result.alreadyExists) await notify(firestore, result.order);
  return result;
};

async function notifyPreorder(firestore: NonNullable<typeof db>, order: Record<string, any>) {
  try { await notifyAdminsOfNewOrder(firestore, order); } catch (error) { console.warn('[preorder-admin-push]', error); }
  await notifyTelegramOfConfirmedPreorder(order);
}

export const confirmPreorderMessage = async (firestore: NonNullable<typeof db>, req: Request, notify = notifyPreorder) => {
  const orderId = validateOrderId(req.body?.orderId);
  if (!orderId) throw new Error('Referência da pré-reserva inválida.');
  const identity = await getRequestIdentity(req, req.body?.guestToken);
  const result = await firestore.runTransaction(async (transaction) => {
    const ref = firestore.collection('orders').doc(orderId);
    const snapshot = await transaction.get(ref);
    const order = snapshot.data();
    if (!order || !(order.userId ? order.userId === identity.userId : order.ownerKey === identity.ownerKey)) {
      throw new Error('Pré-reserva não encontrada nesta sessão. Entre na conta usada no pedido.');
    }
    const now = new Date();
    const patch = preorderMessageConfirmation(order, req.body?.messagePlatform, now);
    if (!patch) return { order: { ...order, id: orderId }, alreadyConfirmed: true };
    transaction.update(ref, { ...patch, updatedAt: FieldValue.serverTimestamp(), statusHistory: FieldValue.arrayUnion({ status: patch.status, date: now.toISOString(), notes: 'Cliente confirmou o envio da mensagem da pré-reserva.' }) });
    transaction.set(firestore.collection('admin_audit_log').doc(), adminAuditEntry({ action: 'confirm_preorder_message', actor: { uid: identity.userId, kind: 'CLIENT' }, target: { type: 'Pré-reserva', id: orderId, label: `#${orderId}` }, before: order, after: { ...order, ...patch }, summary: 'Envio da mensagem confirmado pelo cliente.' }));
    return { order: { ...order, ...patch, id: orderId }, alreadyConfirmed: false };
  });
  if (!result.alreadyConfirmed) await notify(firestore, result.order);
  return result;
};

/**
 * Stores the message-stage checkout as an auditable intent only. The follow-up
 * endpoint finalizes prices, coupon, stock and notifications atomically after
 * the customer explicitly confirms sending their message.
 */
export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });
  const firestore = db;
  if (!firestore) return res.status(503).json({ error: 'O pedido não pode ser registado neste momento. Tente novamente dentro de momentos.' });

  try {
    if (req.body?.action === 'cancel_preorder_customer') {
      const result = await cancelCustomerPreorder(firestore, req);
      return res.status(200).json({ success: true, ...result });
    }
    if (req.body?.action === 'edit_preorder') {
      const result = await editPreorder(firestore, req);
      return res.status(200).json({ success: true, ...result });
    }
    if (req.body?.action === 'confirm_preorder_message') {
      const result = await confirmPreorderMessage(firestore, req);
      return res.status(200).json({ success: true, ...result });
    }
    if (req.body?.action === 'create_preorder') {
      const batchItems = Array.isArray(req.body?.items) ? parsePreorderEditItems(req.body.items) : [];
      if (batchItems.length > 1) {
        const first = batchItems[0];
        const createRequest = { ...req, body: { ...req.body, productId: first.productId, selectedVariant: first.selectedVariant, quantity: first.quantity } } as Request;
        let created: Awaited<ReturnType<typeof createPreorder>> | null = null;
        try {
          created = await createPreorder(firestore, createRequest, async () => undefined);
          const editRequest = { ...req, body: { ...req.body, action: 'edit_preorder', orderId: req.body.idempotencyKey, items: batchItems } } as Request;
          const result = await editPreorder(firestore, editRequest);
          return res.status(200).json({ success: true, ...result });
        } catch (error) {
          if (created && !created.alreadyExists) await notifyPreorder(firestore, created.order);
          throw error;
        }
      }
      const result = await createPreorder(firestore, req);
      return res.status(200).json({ success: true, ...result });
    }
    const orderId = validateOrderId(req.body?.idempotencyKey ?? req.body?.order?.id);
    if (!orderId) return res.status(400).json({ error: 'Número de encomenda inválido. Volte ao carrinho e tente novamente.' });

    const identity = await getRequestIdentity(req, req.body?.guestToken);
    const items = parseItems(req.body?.items ?? req.body?.order?.items);
    const shippingInfo = validateShippingInfo(req.body?.shippingInfo ?? req.body?.order?.shippingInfo);
    const requestTotal = Number(req.body?.order?.total);
    const total = Number.isFinite(requestTotal) && requestTotal >= 0 && requestTotal <= 100000
      ? roundMoney(requestTotal)
      : roundMoney(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
    const requestedCoupon = String(req.body?.order?.couponCode || '').trim().toUpperCase().slice(0, 80);
    const requestedDiscount = Number(req.body?.order?.discountValue);

    const result = await firestore.runTransaction(async (transaction) => {
      const orderRef = firestore.collection('orders').doc(orderId);
      const existingSnapshot = await transaction.get(orderRef);
      if (existingSnapshot.exists) {
        const existing = existingSnapshot.data() || {};
        const belongsToCurrentOwner = existing.userId
          ? existing.userId === identity.userId
          : existing.ownerKey === identity.ownerKey;
        if (!belongsToCurrentOwner) {
          throw new Error('Este número de encomenda já está em utilização. Volte ao carrinho e tente novamente.');
        }
        return { order: { id: orderId, ...existing }, alreadyExists: true };
      }

      const createdAt = new Date().toISOString();
      const order = {
        id: orderId,
        date: createdAt,
        total,
        status: 'A confirmar',
        statusHistory: [{
          status: 'A confirmar',
          date: createdAt,
          notes: 'Pedido enviado por mensagem; aguarda a confirmação do cliente.',
        }],
        items: items.map((item) => ({ ...item, addedAt: createdAt })),
        userId: identity.userId,
        ownerKey: identity.ownerKey,
        shippingInfo,
        stockDeducted: false,
        awaitingCustomerConfirmation: true,
        confirmationDeadlineAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        storeShippingCost: 5.4,
        ...(requestedCoupon ? { couponCode: requestedCoupon } : {}),
        hasNewLoyaltyTerms: !!(req.body?.order?.allCoinsUsedCents || req.body?.order?.referralCode),
        ...(Number.isFinite(requestedDiscount) && requestedDiscount > 0 ? { discountValue: roundMoney(Math.min(requestedDiscount, total)) } : {}),
        schemaVersion: 2,
      };
      transaction.set(orderRef, { ...order, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      transaction.set(firestore.collection('admin_audit_log').doc(), adminAuditEntry({
        action: 'create_order_draft',
        actor: { uid: identity.userId, kind: 'CLIENT' },
        target: { type: 'Encomenda', id: orderId, label: `#${orderId}` },
        before: null,
        after: order,
        summary: 'Pedido iniciado pelo cliente; aguarda confirmação final.',
      }));
      return { order, alreadyExists: false };
    });

    return res.status(200).json({ success: true, ...result });
  } catch (error: any) {
    const message = String(error?.message || 'Não foi possível registar o pedido.');
    console.error('[create-order-draft]', error);
    if (req.body?.action === 'create_preorder') {
      return res.status(/vaga|produto|versão|pré-reserva|sinal|prazo/i.test(message) ? 409 : 400).json({ error: message });
    }
    return res.status(/número de encomenda|carrinho|morada|artigo/i.test(message) ? 400 : 409).json({ error: message });
  }
}
