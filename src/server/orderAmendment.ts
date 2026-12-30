import type { Request, Response } from 'express';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { getRequestIdentity } from '../../services/server/request-identity.js';
import { allocateReservationSummaries, getBatchPhysical, getMatchingBatches, normaliseVariant, syncInventoryReservedSummary, syncPublicProductStock, toReservationRecord } from '../../services/server/stock-utils.js';
import { orderQuantityHolds } from './orderQuantityReservations.js';
import { canAmendOrder, amendmentTotals, money } from '../domain/orderAmendment.js';
import { normalizeProductAvailabilityMode } from '../domain/productAvailability.js';
import { effectiveProductPrice } from '../domain/productPricing.js';
import { adminAuditEntry } from './adminAudit.js';
import { fixedFilamentColor, notifyTelegramOfAmendedOrder } from '../../services/server/order-telegram.js';
import { notifyAdminsOfNewOrder } from '../../services/server/admin-push.js';

export function createOrderAmendmentHandler(database: Firestore, identify = getRequestIdentity, telegram = notifyTelegramOfAmendedOrder, push = notifyAdminsOfNewOrder) {
  return async (req: Request, res: Response) => {
    try {
      const identity = await identify(req);
      if (!identity.userId) return res.status(403).json({ error: 'Inicie sessão para alterar uma encomenda.' });
      const orderId = String(req.body?.orderId || '').replace(/^#+/, '');
      const requestId = String(req.body?.requestId || '');
      if (!/^AS-\d{6,12}$/.test(orderId) || !/^[a-zA-Z0-9-]{16,80}$/.test(requestId)) throw new Error('Referência da alteração inválida.');
      const preview = req.body.preview === true;
      const raw = req.body.items;
      if (!Array.isArray(raw) || !raw.length || raw.length > 20) throw new Error('Escolha entre 1 e 20 artigos para acrescentar.');
      const grouped = new Map<string, { productId: number; selectedVariant: string; quantity: number }>();
      for (const i of raw) {
        const productId = Number(i?.productId), quantity = Number(i?.quantity), selectedVariant = String(i?.selectedVariant || '').trim().slice(0, 120);
        if (!Number.isSafeInteger(productId) || productId <= 0 || !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 20) throw new Error('Quantidade ou artigo inválido.');
        const key = `${productId}:${normaliseVariant(selectedVariant)}`;
        const next = quantity + (grouped.get(key)?.quantity || 0);
        if (next > 20) throw new Error('Máximo de 20 unidades por versão.');
        grouped.set(key, { productId, selectedVariant, quantity: next });
      }
      const result = await database.runTransaction(async tx => {
        const orderRef = database.collection('orders').doc(orderId);
        const changeRef = orderRef.collection('amendments').doc(requestId);
        const [snapshot, previous] = await Promise.all([tx.get(orderRef), tx.get(changeRef)]);
        if (!snapshot.exists) throw new Error('Encomenda não encontrada.');
        const order = snapshot.data()!;
        if (order.userId !== identity.userId) throw new Error('Não tem permissão para alterar esta encomenda.');
        if (previous.exists && !preview) return { order: { ...order, id: orderId }, change: previous.data()!, alreadyApplied: true };
        if (!canAmendOrder(order)) throw new Error('Esta encomenda já está em preparação ou não permite alterações. Contacte a loja.');
        if (Number(req.body.revision) !== Number(order.amendmentRevision || 0)) throw new Error('A encomenda foi atualizada. Feche e volte a abrir a edição.');
        if (Number(order.amendmentRevision || 0) >= 30) throw new Error('Contacte a loja para fazer mais alterações.');
        const now = new Date().toISOString();
        const additions: any[] = [], contexts: any[] = [];
        for (const productId of new Set([...grouped.values()].map(i => i.productId))) {
          const productRef = database.collection('products_public').doc(String(productId));
          const [product, lots, reservations] = await Promise.all([tx.get(productRef),
            tx.get(database.collection('products_inventory').where('publicProductId', '==', productId)),
            tx.get(database.collection('stock_reservations').where('productId', '==', productId))]);
          if (!product.exists || lots.empty) throw new Error('Um artigo deixou de estar disponível.');
          const data = product.data()!;
          if (data.isFreebie || ['COMING_SOON', 'OUT_OF_STOCK'].includes(normalizeProductAvailabilityMode(data))) throw new Error('Este artigo não pode ser acrescentado à encomenda.');
          const active = reservations.docs.map(toReservationRecord).filter((r): r is NonNullable<typeof r> => !!r && r.expiresAtMs > Date.now());
          const expectedHolds = orderQuantityHolds(orderId, order.items).filter(h => h.productId === productId);
          const actualHolds = active.filter(r => r.ownerKey === `order:${orderId}`);
          if (actualHolds.length !== expectedHolds.length || expectedHolds.some(h => !actualHolds.some(r => r.id === h.id && r.quantity === h.quantity))) throw new Error('A reserva original precisa de ser verificada pela loja antes de acrescentar artigos.');
          const allocation = allocateReservationSummaries(lots.docs, active);
          const planned = new Map<string, number>();
          for (const item of [...grouped.values()].filter(i => i.productId === productId)) {
            const key = normaliseVariant(item.selectedVariant);
            const variants = Array.isArray(data.variants) ? data.variants : [];
            const variant = variants.find((v: any) => normaliseVariant(v.name) === key);
            if ((variants.length > 0 && !variant) || (!variants.length && key)) throw new Error('Escolha uma versão válida do produto.');
            const existing = order.items.filter((i: any) => i.productId === productId && normaliseVariant(i.selectedVariant) === key).reduce((s: number, i: any) => s + Number(i.quantity), 0);
            if (existing + item.quantity > Math.min(20, Number(data.maxQuantityPerOrder || 20))) throw new Error('A quantidade ultrapassa o limite por encomenda.');
            const physical = getMatchingBatches(lots.docs, key).reduce((s, lot) => s + getBatchPhysical(lot.data()).available, 0);
            const reserved = active.filter(r => r.variantKey === key || (!r.variantKey && !!key)).reduce((s, r) => s + r.quantity, 0);
            if (physical - reserved < item.quantity) throw new Error(`Stock insuficiente para ${data.name}.`);
            let needed = item.quantity;
            for (const lot of getMatchingBatches(lots.docs, key)) {
              const take = Math.min(needed, Math.max(0, getBatchPhysical(lot.data()).available - (allocation.get(lot.id) || 0) - (planned.get(lot.id) || 0)));
              planned.set(lot.id, (planned.get(lot.id) || 0) + take);
              needed -= take;
            }
            if (needed > 0) throw new Error(`Stock insuficiente para ${data.name}.`);
            const price = variant ? Number(variant.price) : effectiveProductPrice(data);
            if (!Number.isFinite(price) || price <= 0) throw new Error('Preço inválido. Contacte a loja.');
            const fixedColor = !item.selectedVariant ? fixedFilamentColor(data) : '';
            additions.push({ ...item, ...(fixedColor ? { color: fixedColor } : {}), name: String(data.name || 'Produto'), price: money(price), image: variant?.image || data.image || '', addedAt: now });
          }
          contexts.push({ productId, productRef, product, lots, active });
        }
        const totals = amendmentTotals(order, additions.reduce((s, i) => s + i.price * i.quantity, 0));
        if (order.items.length + additions.length > 60) throw new Error('Contacte a loja para acrescentar mais artigos.');
        const change = { requestId, revision: Number(order.amendmentRevision || 0) + 1, date: now, additions, updatedItems: [...order.items, ...additions], previousTotal: order.total, ...totals };
        const nextOrder = { ...order, id: orderId, items: [...order.items, ...additions], subtotal: totals.subtotal, shippingCost: totals.shippingCost, total: totals.total,
          status: totals.due > 0 ? 'Processamento' : order.status, amendmentRevision: change.revision,
          amendmentPayment: { paidAmount: totals.paidAmount, due: totals.due, refundDue: totals.refundDue, updatedAt: now },
          lastAmendment: change,
          statusHistory: [...(order.statusHistory || []), { status: 'Encomenda alterada', date: now, notes: `Cliente acrescentou ${additions.reduce((s, i) => s + i.quantity, 0)} artigo(s). Total ${totals.total.toFixed(2)} EUR; por pagar ${totals.due.toFixed(2)} EUR.` }] };
        if (preview) return { order: nextOrder, change, alreadyApplied: false };
        if (Math.abs(Number(req.body.expectedTotal) - totals.total) > 0.001 || !Number.isFinite(Number(req.body.expectedTotal))) throw new Error('O preço mudou. Reveja o resumo antes de finalizar.');
        for (const context of contexts) {
          const holds = orderQuantityHolds(orderId, nextOrder.items).filter(h => h.productId === context.productId);
          const remaining = context.active.filter((r: any) => r.ownerKey !== `order:${orderId}`);
          for (const hold of holds) {
            tx.set(database.collection('stock_reservations').doc(hold.id), { ...hold, updatedAt: now });
            remaining.push(toReservationRecord({ id: hold.id, data: () => hold } as any)!);
          }
          syncInventoryReservedSummary(tx, context.lots.docs, remaining);
          syncPublicProductStock(tx, context.product, context.productRef, context.lots.docs, remaining);
        }
        tx.update(orderRef, { ...nextOrder, updatedAt: FieldValue.serverTimestamp() });
        tx.set(changeRef, { ...change, notificationState: 'PENDING' });
        tx.set(database.collection('admin_audit_log').doc(), adminAuditEntry({ action: 'customer_amend_order', actor: { uid: identity.userId, kind: 'CLIENT' }, target: { type: 'Encomenda', id: orderId, label: `#${orderId}` }, before: order, after: nextOrder, summary: 'Cliente acrescentou artigos à encomenda; pagamento anterior preservado e quantidades reservadas sem selecionar S/N.' }));
        return { order: nextOrder, change, alreadyApplied: false };
      });
      if (!preview) {
        const changeRef = database.collection('orders').doc(orderId).collection('amendments').doc(requestId);
        const claim = await database.runTransaction(async tx => {
          const snapshot = await tx.get(changeRef), data = snapshot.data()!;
          if (data.notificationState === 'SENT') return 'sent';
          if (Number(data.notificationLeaseUntil || 0) > Date.now()) return 'busy';
          tx.update(changeRef, { notificationLeaseUntil: Date.now() + 120000 });
          return 'claimed';
        });
        let notificationSent = claim === 'sent';
        if (claim === 'claimed') {
          const notice = await telegram(result.order, result.change).catch(() => ({ sent: false, skipped: false }));
          notificationSent = notice.sent;
          await changeRef.update({ notificationState: notice.sent ? 'SENT' : 'PENDING', notificationLeaseUntil: 0 });
        }
        if (!result.alreadyApplied) await push(database, { ...result.order, notificationKind: 'order_amended' }).catch(() => undefined);
        return res.status(200).json({ success: true, ...result, notificationSent });
      }
      return res.status(200).json({ success: true, ...result });
    } catch (error: any) {
      const message = String(error?.message || 'Não foi possível guardar a alteração.');
      return res.status(/permissão|sessão/i.test(message) ? 403 : 409).json({ error: message });
    }
  };
}
