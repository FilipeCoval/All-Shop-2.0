import assert from 'node:assert/strict';
import { createOrderAmendmentHandler } from '../src/server/orderAmendment';
import { amendmentTotals, canAmendOrder, assertAmendmentPaid, settledAmendmentPayment } from '../src/domain/orderAmendment';
import { orderQuantityHolds } from '../src/server/orderQuantityReservations';
import { planStoredOrderFulfillment } from '../src/server/orderFulfillment';
import { notifyTelegramOfAmendedOrder } from '../services/server/order-telegram';

const docs = new Map<string, any>();
let sequence = 0, notices = 0, pushes = 0, actor = 'client', failNotice = false;
let conflict: (() => void) | undefined;
const ref = (path: string): any => ({ path, id: path.split('/').pop(), collection: (name: string) => query(`${path}/${name}`), update: async (data: any) => docs.set(path, { ...docs.get(path), ...data }) });
const snapshot = (r: any) => ({ id: r.id, ref: r, exists: docs.has(r.path), data: () => structuredClone(docs.get(r.path)) });
const query = (name: string, conditions: any[] = []): any => ({ name, conditions,
  where: (key: string, op: string, value: any) => query(name, [...conditions, [key, value]]), doc: (id = `auto-${++sequence}`) => ref(`${name}/${id}`) });
const database: any = { collection: query, runTransaction: async (body: any) => {
  const attempt = async () => {
    const writes: (() => void)[] = [];
    const result = await body({
      get: async (q: any) => {
        assert.equal(writes.length, 0, 'No reads after writes');
        if (q.path) return snapshot(q);
        const found = [...docs].filter(([p, v]) => p.startsWith(q.name + '/') && q.conditions.every(([k, v2]: any) => v[k] === v2)).map(([p]) => snapshot(ref(p)));
        return { docs: found, empty: !found.length };
      },
      set: (r: any, d: any) => writes.push(() => docs.set(r.path, d)),
      update: (r: any, d: any) => writes.push(() => docs.set(r.path, { ...docs.get(r.path), ...d })),
    });
    return { result, writes };
  };
  let a = await attempt();
  if (conflict) { const fn = conflict; conflict = undefined; fn(); a = await attempt(); }
  a.writes.forEach(w => w()); return a.result;
} };
const identify: any = async () => ({ userId: actor, email: 'test@example.test' });
const telegram: any = async (order: any, change: any) => {
  assert.ok(docs.has(`orders/${order.id}/amendments/${change.requestId}`), 'Notify only after commit');
  notices++; return { sent: !failNotice, skipped: false };
};
const handler = createOrderAmendmentHandler(database, identify, telegram, (async () => { pushes++; }) as any);
const id = 'AS-123456', requestId = '12345678-1234-1234-1234-123456789012';
function seed() {
  docs.clear(); notices = 0; pushes = 0; actor = 'client'; failNotice = false;
  docs.set(`orders/${id}`, { userId: 'client', status: 'Pago', stockReservationMode: 'QUANTITY', stockDeducted: false, total: 12, items: [{ productId: 1, name: 'Original', price: 12, quantity: 1 }], shippingInfo: { name: 'Cliente', deliveryMethod: 'Pickup' } });
  docs.set('products_public/1', { name: 'Novo preço', price: 14, stock: 3 });
  docs.set('products_inventory/lot', { publicProductId: 1, quantityBought: 4, quantitySold: 0, units: ['a','b','c','d'].map(id => ({ id, status: 'AVAILABLE' })) });
  for (const hold of orderQuantityHolds(id, [{ productId: 1, quantity: 1 }])) docs.set(`stock_reservations/${hold.id}`, hold);
}
const call = async (extra: any = {}) => {
  let code = 0, data: any;
  await handler({ method: 'POST', body: { orderId: id, requestId, revision: 0, items: [{ productId: 1, quantity: 1 }], expectedTotal: 26, ...extra } } as any,
    { status: (c: number) => { code = c; return { json: (d: any) => { data = d; } }; } } as any);
  return { code, data };
};
seed();
const before = structuredClone(docs.get('products_inventory/lot'));
const count = docs.size;
assert.equal((await call({ preview: true })).data.order.total, 26);
assert.equal(docs.size, count); assert.equal(notices, 0);
assert.equal((await call({ expectedTotal: 1 })).code, 409); assert.equal(notices, 0);
actor = 'intruder'; assert.equal((await call()).code, 403); actor = 'client';
assert.equal((await call({ revision: 3 })).code, 409);
assert.equal((await call({ items: [{ productId: 1, quantity: -1 }] })).code, 409);
assert.equal((await call({ items: [{ productId: 1, quantity: 4 }] })).code, 409);
const saved = await call({ items: [{ productId: 1, quantity: 1, price: 0.01 }] });
assert.equal(saved.code, 200);
const order = docs.get(`orders/${id}`);
assert.equal(order.items[0].price, 12); assert.equal(order.items[1].price, 14);
assert.equal(order.total, 26); assert.equal(order.amendmentPayment.paidAmount, 12); assert.equal(order.amendmentPayment.due, 14);
assert.equal(order.status, 'Processamento'); assert.equal(docs.get('products_public/1').stock, 2);
assert.deepEqual(docs.get('products_inventory/lot').units, before.units);
assert.equal(docs.get('products_inventory/lot').quantitySold, 0);
assert.equal(notices, 1); assert.equal(pushes, 1);
const fulfillment = planStoredOrderFulfillment({ orderId: id, orderItems: order.items, lots: [{ id: 'lot', ...before }], serialNumbers: ['c', 'd'], stockDeducted: false, stockReservationMode: 'QUANTITY', fulfilledAt: 'test' });
assert.deepEqual(fulfillment.itemSerials, [['c'], ['d']], 'Original and added units with different prices can be prepared independently');
assert.equal((await call()).code, 200); assert.equal(notices, 1); assert.equal(pushes, 1);
assert.throws(() => assertAmendmentPaid(order), /pagamento/);
const settled = settledAmendmentPayment(order, 'now')!;
assert.equal(settled.paidAmount, 26); assert.equal(settled.due, 0);
assert.doesNotThrow(() => assertAmendmentPaid({ ...order, amendmentPayment: settled }));
assert.equal((await call({ requestId: requestId + '2', revision: 1, expectedTotal: 40 })).code, 200);
assert.equal(docs.get(`orders/${id}`).amendmentPayment.paidAmount, 12);
assert.equal(docs.get(`orders/${id}`).amendmentPayment.due, 28);
for (const patch of [{ status: 'Enviado' }, { fulfilledAt: 'now' }, { fulfillmentStatus: 'IN_PROGRESS' }, { trackingNumber: 'T' }, { packages: [{}] }, { stockDeducted: true }, { preorder: {} }, { cancellationRequest: { status: 'Pendente' } }]) assert.equal(canAmendOrder({ ...order, ...patch }), false);
seed();
failNotice = true; assert.equal((await call()).data.notificationSent, false);
failNotice = false; assert.equal((await call()).data.notificationSent, true);
assert.equal(docs.get(`orders/${id}`).items.length, 2); assert.equal(pushes, 1);
seed();
const otherHold = orderQuantityHolds('AS-654321', [{ productId: 1, quantity: 3 }])[0];
docs.set(`stock_reservations/${otherHold.id}`, otherHold);
assert.equal((await call()).code, 409); assert.equal(notices, 0);
seed();
docs.set('products_public/2', { name: 'Cores', stock: 2, variants: [{ name: 'Preto', price: 5 }, { name: 'Branco', price: 6 }] });
docs.set('products_inventory/generic', { publicProductId: 2, quantityBought: 2, quantitySold: 0 });
assert.equal((await call({ preview: true, items: [{ productId: 2, quantity: 1 }] })).code, 409, 'Require a real variant');
assert.equal((await call({ preview: true, items: [{ productId: 2, selectedVariant: 'Preto', quantity: 2 }, { productId: 2, selectedVariant: 'Branco', quantity: 1 }] })).code, 409, 'Generic lots cannot be allocated twice across variants');
assert.equal((await call({ preview: true, items: [{ productId: 2, selectedVariant: 'Branco', quantity: 1 }] })).data.order.total, 18);
seed();
for (const [path, hold] of docs) if (path.startsWith('stock_reservations/')) docs.delete(path);
assert.equal((await call()).code, 409, 'Do not silently resurrect missing original holds');
seed(); conflict = () => docs.set(`orders/${id}`, { ...docs.get(`orders/${id}`), status: 'Enviado' });
assert.equal((await call()).code, 409); assert.equal(notices, 0); assert.equal(docs.get(`orders/${id}`).total, 12);
const refund = amendmentTotals({ total: 53.99, status: 'Pago', items: [{ price: 49, quantity: 1 }], shippingInfo: { deliveryMethod: 'Shipping' } }, 1);
assert.equal(refund.total, 54.99); assert.equal(refund.refundDue, 0);
const registeredFree = amendmentTotals({ total: 64.99, userId: 'client', status: 'Pago', items: [{ price: 64, quantity: 1 }], shippingInfo: { deliveryMethod: 'Shipping' } }, 1);
assert.equal(registeredFree.total, 65); assert.equal(registeredFree.shippingCost, 0);
assert.doesNotThrow(() => assertAmendmentPaid({ amendmentPayment: { due: 10 }, shippingInfo: { paymentMethod: 'Cobrança' } }), 'Preserve payment on delivery');

// Chunked Telegram messages: no live credential, no real network or order.
const fetchBefore = globalThis.fetch, tokenBefore = process.env.TELEGRAM_BOT_TOKEN, chatBefore = process.env.TELEGRAM_CHAT_ID;
try {
  process.env.TELEGRAM_BOT_TOKEN = 'test-not-a-real-token'; process.env.TELEGRAM_CHAT_ID = 'test';
  const messages: string[] = [];
  globalThis.fetch = (async (_url: any, options: any) => { const data = JSON.parse(options.body); messages.push(data.text || data.caption); return { ok: true, json: async () => ({ ok: true }) }; }) as any;
  const items = Array.from({ length: 60 }, (_, i) => ({ name: `Produto-${i}-` + 'x'.repeat(85), selectedVariant: 'v'.repeat(60), quantity: 1, price: 10 }));
  await notifyTelegramOfAmendedOrder({ id, shippingInfo: { name: 'Cliente', street: 'Rua Teste', doorNumber: '1', zip: '1234-567', city: 'Leiria' } }, { revision: 1, total: 600, updatedItems: items, additions: items.slice(0, 20), due: 10 });
  assert.ok(messages.length > 1); assert.ok(messages.every(m => m.length < 4000));
  assert.ok(messages.join('\n').includes('ENCOMENDA ALTERADA')); assert.ok(messages.join('\n').includes('Produto-59-')); assert.ok(messages.join('\n').includes('Rua Teste'));
} finally {
  globalThis.fetch = fetchBefore;
  if (tokenBefore === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = tokenBefore;
  if (chatBefore === undefined) delete process.env.TELEGRAM_CHAT_ID; else process.env.TELEGRAM_CHAT_ID = chatBefore;
}
console.log('Order amendments: ownership, preview, stock, price locks, payment, refund, retry, fulfillment race and distinct Telegram notices passed.');
