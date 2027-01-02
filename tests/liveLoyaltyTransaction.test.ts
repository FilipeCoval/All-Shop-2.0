import assert from 'node:assert/strict';
import handler from '../src/server/adminRoutes/loyalty';
import { ApiError } from '../src/server/adminAuth';

let now = Date.parse('2027-01-27T12:00:00Z');
const documents = new Map<string, {value: any; version: number}>();
const put = (path: string, value: any) => documents.set(path, {value, version: (documents.get(path)?.version ?? 0) + 1});
const ref = (path: string) => ({path, id: path.split('/').pop()!, delete: async () => { documents.delete(path); }});
const snapshot = (reference: ReturnType<typeof ref>) => ({...reference, ref: reference, exists: documents.has(reference.path), data: () => {
    const value = documents.get(reference.path)?.value;
    return reference.path.startsWith('loyalty_checkout_receipts_v1/') && value ? {...value, recordedAt: {toMillis: () => value.recordedAt}} : value;
  },
  updateTime: { toDate: () => new Date(now), nanoseconds: documents.get(reference.path)?.version ?? 0 }});
const query = (reference: any) => {
  const docs = [...documents.keys()].filter(path => path.startsWith(reference.name + '/') && (!reference.field || (reference.operator === 'in' ? reference.value.includes(documents.get(path)?.value[reference.field]) : documents.get(path)?.value[reference.field] === reference.value))).map(path => snapshot(ref(path)));
  return {docs, empty: !docs.length, size: docs.length};
};
const db: any = { collection: (name: string) => ({name, doc: (id: string) => ref(name + '/' + id), where: (field: string, operator: string, value: any) => ({name, field, operator, value})}),
  runTransaction: async (body: (tx: any) => Promise<any>, options?: {readOnly?: boolean}) => {
    const writes: Array<() => void> = [];
    const result = await body({get: async (r: any) => { assert.equal(writes.length, 0); return r.path ? snapshot(r) : query(r); },
      delete: (r:any) => {assert(!options?.readOnly);writes.push(()=>documents.delete(r.path));},
      set: (r: any, value: any, opts?:{merge?:boolean}) => { assert(!options?.readOnly); writes.push(() => put(r.path, opts?.merge?{...documents.get(r.path)?.value,...value}:value)); }});
    writes.forEach(write => write()); return result;
  }};
const order = { id: 'AS-1', date: '2027-01-01T00:00:00Z', userId: 'buyer', status: 'Entregue', total: 60, shippingCost: 5, storeShippingCost: 6, totalProductCost: 31,
  statusHistory: [{status: 'Entregue', date: '2027-01-10T12:00:00Z'}], shippingInfo: {deliveryMethod: 'Shipping'}, items: [{ productId: 1, quantity: 1, unitIds: ['u1'] }] };
put('orders/legacy-order', order);
const proofPath = 'loyalty_checkout_receipts_v1/AS-1';
const receipt = (at: string) => ({orderId: 'AS-1', userId: 'buyer', recordedAt: Date.parse(at),loyaltyVersion:2,eligibility:{buyerMestre:false,referrerUid:null,referrerMestre:false,alreadyQualified:false}});
put(proofPath, receipt('2027-01-01T00:00:00Z'));
put('products_inventory/lot', { publicProductId: 1, purchasePrice: 31, units: [{id: 'u1', status: 'SOLD', soldToOrder: 'AS-1'}] });
put('users/buyer', { tier: 'Bronze', loyaltyPoints: 123 });
put('users/other', { tier: 'Bronze', loyaltyPoints: 55 });
const call = async (action: string, token: string, body: Record<string, unknown> = {}) => {
  let result: any;
  const response: any = { setHeader: () => {}, status(code: number) { assert.equal(code, 200); return this; }, json(value: any) { result = value; return this; } };
  await handler({method: 'POST', headers: {authorization: 'Bearer ' + token}, body: {action, ...body}} as any, response, {
    database: db, now: () => now, authenticateAdmin: async request => {
      if (request.headers.authorization !== 'Bearer admin') throw new ApiError(403, 'Denied');
      return {uid: 'admin', email: 'admin@example.test'};
    }, authenticateCustomer: async bearer => ['buyer', 'other'].includes(bearer) ? {uid: bearer} : null,
  });
  return result;
};
await assert.rejects(call('list', 'buyer'), /Denied/);
await assert.rejects(call('my_progress', 'bad'), /sessão expirou/);
// Before January 1 absolutely no new program confirmation; even if a future-dated document was created.
now = Date.parse('2026-12-27T12:00:00Z');
const beforeLaunch = (await call('list', 'admin')).rows[0];
assert(beforeLaunch.outsideProgram && !beforeLaunch.canRecordFreight);
await assert.rejects(call('verify', 'admin', {documentId: beforeLaunch.documentId, fingerprint: beforeLaunch.fingerprint, confirmed: true}), /1 de janeiro/);
assert.equal((await call('my_progress', 'buyer')).progress.confirmedOrders, 0);
now = Date.parse('2027-01-27T12:00:00Z');
put('orders/legacy-order', {...order, date: '2026-12-31T23:59:59Z'});
const historical = (await call('list', 'admin')).rows[0];
assert(historical.outsideProgram && !historical.canRecordFreight);
await assert.rejects(call('verify', 'admin', {documentId: historical.documentId, fingerprint: historical.fingerprint, confirmed: true}), /mudaram/);
await assert.rejects(call('record_freight', 'admin', {documentId: historical.documentId, fingerprint: historical.fingerprint, cents: 100, confirmed:true}), /mudaram/);
put('orders/legacy-order', order);
put(proofPath, receipt('2026-12-31T23:59:59Z'));
assert.equal((await call('list', 'admin')).rows[0].state,'review', 'A date edit cannot convert a 2026 checkout into a new sale');
put(proofPath, receipt('2027-01-01T00:00:00Z'));
put(proofPath, {...receipt('2027-01-01T00:00:00Z'),loyaltyVersion:1});
assert.equal((await call('list', 'admin')).rows[0].state,'review');
put(proofPath, {...receipt('2027-01-01T00:00:00Z'),eligibility:null});
assert.equal((await call('list', 'admin')).rows[0].state,'review');
put(proofPath, receipt('2027-01-01T00:00:00Z'));
let first = (await call('list', 'admin')).rows[0];
assert.equal(first.state, 'eligible'); assert.equal(first.verified, false);
await assert.rejects(call('verify', 'buyer', { documentId: first.documentId, fingerprint: first.fingerprint, confirmed: true }), /Denied/);
await assert.rejects(call('verify', 'admin', { documentId: first.documentId, fingerprint: 'bogus', confirmed: true }), /mudaram/);
await assert.rejects(call('verify', 'admin', {documentId: first.documentId, fingerprint: first.fingerprint, confirmed: true}), /portes/);
await assert.rejects(call('record_freight', 'buyer', { documentId: first.documentId, fingerprint: first.fingerprint, cents: 700, confirmed: true }), /Denied/);
await assert.rejects(call('record_freight', 'admin', { documentId: first.documentId, fingerprint: first.fingerprint, cents: -1, confirmed: true }), /cêntimos/);
const beforeFreight = structuredClone([...documents]);
const recorded = (await call('record_freight', 'admin', {documentId: first.documentId, fingerprint: first.fingerprint, cents: 700, confirmed: true})).rows[0];
assert.equal(recorded.freightCents, 700);
assert.equal(recorded.recordedFreight, true);
assert.equal(recorded.contributionCents, first.contributionCents - 100);
assert.equal(recorded.shippingNeedsConfirmation, false);
assert.equal(documents.get('orders/legacy-order')?.value.storeShippingCost,7);
assert.deepEqual([...documents].filter(([key])=>!key.startsWith('loyalty_actual_freight_v1/')&&!key.startsWith('admin_audit_log/')&&!key.startsWith('orders/')),beforeFreight.filter(([key])=>!key.startsWith('orders/')));
await assert.rejects(call('record_freight', 'admin', {documentId: first.documentId, fingerprint: first.fingerprint, cents: 800, confirmed: true}), /mudaram/);
first = recorded;
const before = structuredClone([...documents]);
const approved = await call('verify', 'admin', {documentId: first.documentId, fingerprint: first.fingerprint, confirmed: true});
assert.equal(approved.rows[0].verified, true);
assert.equal(documents.size, before.length + 3);
assert.equal(documents.get('loyalty_customer_profile_v1/buyer')?.value.confirmedOrders,1);
assert.equal(documents.get('users/buyer')?.value.loyaltyPoints,123);
assert.deepEqual([...documents].filter(([key]) => key.startsWith('orders/')||key.startsWith('products_inventory/')), before.filter(([key])=>key.startsWith('orders/')||key.startsWith('products_inventory/')), 'Order and stock writes are forbidden in settlement');
await call('verify', 'admin', {documentId: first.documentId, fingerprint: first.fingerprint, confirmed: true});
assert.equal(documents.size, before.length + 3, 'Confirmation is idempotent');
assert.equal(documents.get('loyalty_customer_profile_v1/buyer')?.value.confirmedOrders,1);
const own = (await call('my_progress', 'buyer')).progress;
assert.equal(own.confirmedOrders, 1);
assert.equal((await call('my_progress', 'other', {userId: 'buyer'})).progress.confirmedOrders, 0);
assert(!JSON.stringify(own).includes('contributionCents'));
const changed = (await call('record_freight', 'admin', {documentId: first.documentId, fingerprint: first.fingerprint, cents: 750, confirmed: true})).rows[0];
assert.equal(changed.verified, false);
assert.equal(changed.recordedFreight,true);
assert.equal((await call('my_progress', 'buyer')).progress.confirmedOrders, 0);
await call('verify', 'admin', {documentId: changed.documentId, fingerprint: changed.fingerprint, confirmed: true});
assert.equal((await call('my_progress', 'buyer')).progress.confirmedOrders, 1);
put('orders/legacy-order', {...order, status: 'Devolvido'});
assert.equal((await call('list', 'admin')).rows[0].stale, true);
await call('revoke', 'admin', {orderId: 'AS-1'});
assert.equal((await call('my_progress', 'buyer')).progress.confirmedOrders,0);
assert.equal(documents.get('loyalty_sale_rewards_v1/AS-1')?.value.active,false);
assert.equal(documents.get('loyalty_customer_profile_v1/buyer')?.value.balanceCents,0);
console.log('Live loyalty transactions: admin authorization, forged UID, stale source, idempotency, privacy and no order/stock writes passed.');
