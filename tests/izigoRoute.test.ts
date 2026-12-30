import assert from 'node:assert/strict';
import defaultHandler, { createShippingHandler } from '../src/server/adminRoutes/shipping.js';
import { IzigoError } from '../src/server/izigo.js';

const records = new Map<string, any>();
const clone = (value: any) => value === undefined ? undefined : structuredClone(value);
const doc = (path: string): any => ({
  id: path.split('/').pop(), path,
  get: async () => ({ exists: records.has(path), id: path.split('/').pop(), ref: doc(path), data: () => clone(records.get(path)) }),
  create: async (value: any) => { assert.equal(records.has(path), false); records.set(path, clone(value)); },
  update: async (value: any) => { records.set(path, { ...records.get(path), ...clone(value) }); },
});
let transactions: Promise<any> = Promise.resolve();
const database = {
  doc,
  collection: (collection: string) => {
    let start = '', end = '\uffff', after = '', limit = 10000;
    const query: any = { doc: (id: string) => doc(`${collection}/${id}`), orderBy: () => query,
      startAt: (value: string) => { start = value; return query; }, endAt: (value: string) => { end = value; return query; },
      startAfter: (value: string) => { after = value; return query; }, limit: (value: number) => { limit = value; return query; },
      get: async () => { const paths = [...records.keys()].filter(path => path.startsWith(collection + '/') && !path.slice(collection.length + 1).includes('/'))
        .sort().filter(path => { const id = path.slice(collection.length + 1); return id >= start && id <= end && id > after; }).slice(0, limit);
        const docs = await Promise.all(paths.map(path => doc(path).get())); return { docs, empty: !docs.length }; },
    }; return query;
  },
  runTransaction: (operation: any) => {
    const next = transactions.then(() => operation({
      get: (ref: any) => ref.get(), set: (ref: any, value: any) => records.set(ref.path, clone(value)),
      update: (ref: any, value: any) => records.set(ref.path, { ...records.get(ref.path), ...clone(value) }),
      delete: (ref: any) => records.delete(ref.path),
    }));
    transactions = next.catch(() => {}); return next;
  },
};
const calls: Array<{ path: string; body: any }> = [];
let failure: IzigoError | null = null;
let currentMode = 'test';
const handler = createShippingHandler({
  getDatabase: () => database as any, authenticate: async () => ({ uid: 'admin', email: 'admin@example.invalid' }),
  config: () => ({ mode: currentMode, key: 'unused', baseUrl: 'https://unused.invalid' }),
  call: async (path, body) => {
    calls.push({ path, body: clone(body) });
    if (failure) { const error = failure; failure = null; throw error; }
    if (path === '/marcar-recolha') return { numero_recolha: 'DEMO-PCK-GROUP', data_recolha: '2027-01-03', envios: (body as any).envios };
    if (path.startsWith('/anular-envio/')) return { estado: 'anulado' };
    const payload = body as any;
    return { id: `shipment-${payload?.referencia}`, numero_envio: `${currentMode === 'live' ? 'LIVE' : 'DEMO'}-${payload?.referencia}`, estado: 'pendente', transportadora: payload?.transportadora || 'CTT', referencia: payload?.referencia, recolha: payload?.recolha || 'depois', numero_recolha: null, data_recolha: null, etiqueta_pdf: '/v1/etiqueta/test' };
  },
});
async function request(action: string, data = {}, selected = handler, method = 'POST') {
  let confirmation = {};
  if (action === 'create' && method === 'POST' && !Object.hasOwn(data, 'confirmed') && !Object.hasOwn(data, 'confirmation')) {
    const prepared = await request('prepare', data, selected);
    if (prepared.status === 200) confirmation = { confirmed: true, confirmation: prepared.body.confirmation };
  }
  const result = { status: 200, body: null as any };
  const response: any = { setHeader() {}, status(code: number) { result.status = code; return this; }, json(value: any) { result.body = value; return this; } };
  await selected({ method, headers: {}, body: { orderId: 'TEST', action, carrier: 'CTT', weight: 2, volumes: 1, ...confirmation, ...data } } as any, response);
  return result;
}
const originalOrder = { status: 'Pago', shippingInfo: { name: 'Teste', street: 'Rua de Testes', doorNumber: '1', city: 'Lisboa', zip: '1250-146', phone: '912345678' } };
records.set('orders/TEST', clone(originalOrder));

assert.equal((await request('create', {}, defaultHandler, 'GET')).status, 405);
assert.equal((await request('create', {}, defaultHandler)).status, 401);
assert.equal(calls.length, 0, 'No IziGO call without admin authentication');

failure = new IzigoError(504, 'resultado_incerto', 'Timeout', true);
assert.equal((await request('create')).status, 504);
assert.ok(records.get('izigo_shipments/test_TEST').payload, 'Persist before remote call');
const firstPayload = clone(calls[0].body);
records.set('orders/TEST', { ...clone(originalOrder), shippingInfo: { ...originalOrder.shippingInfo, name: 'Morada entretanto alterada' } });
assert.equal((await request('discard_draft')).status, 409, 'Cannot discard uncertain creation');
assert.equal((await request('create', { carrier: 'DPD', weight: 5 })).status, 200);
assert.deepEqual(calls[1].body, firstPayload, 'Recovery reuses exact original snapshot');
const count = calls.length;
await request('create'); assert.equal(calls.length, count, 'Existing shipment is returned without creating again');
assert.deepEqual(records.get('orders/TEST').status, 'Pago', 'No dispatch or stock mutation');

failure = new IzigoError(504, 'resultado_incerto', 'Pickup uncertain', true);
assert.equal((await request('pickup')).status, 504);
assert.equal(records.get('izigo_shipments/test_TEST').blocked, true);
const afterPickup = calls.length;
assert.equal((await request('pickup')).status, 409);
assert.equal((await request('close')).status, 409);
assert.equal(calls.length, afterPickup, 'Uncertain pickup cannot be silently repeated');

records.delete('izigo_shipments/test_TEST');
failure = new IzigoError(400, 'campo_invalido', 'Rejected');
assert.equal((await request('create')).status, 400);
assert.equal((await request('discard_draft')).status, 200, 'Definitive rejection permits correction');
assert.equal(records.has('izigo_shipments/test_TEST'), false);

failure = new IzigoError(409, 'referencia_incerta', 'Contact IziGO', true);
await request('create');
const beforeBlocked = calls.length;
assert.equal((await request('create')).status, 409);
assert.equal(calls.length, beforeBlocked, 'Uncertain reference is blocked');
records.delete('izigo_shipments/test_TEST');
const beforeConcurrent = calls.length;
const concurrent = await Promise.all([request('create'), request('create')]);
assert.ok(concurrent.some((result) => result.status === 200));
assert.ok(concurrent.every((result) => [200, 409].includes(result.status)));
assert.equal(calls.length - beforeConcurrent, 1, 'Concurrent create submits only once');
const previousVercelEnv = process.env.VERCEL_ENV;
const previousValidation = process.env.IZIGO_PREVIEW_VALIDATION_ENABLED;
try {
  process.env.VERCEL_ENV = 'production'; process.env.IZIGO_PREVIEW_VALIDATION_ENABLED = 'true';
  assert.equal((await request('preview_start')).status, 403, 'Preview fixture forbidden in production');
  process.env.VERCEL_ENV = 'preview'; process.env.IZIGO_PREVIEW_VALIDATION_ENABLED = 'false';
  assert.equal((await request('preview_start')).status, 403, 'Preview fixture requires explicit enablement');
  process.env.IZIGO_PREVIEW_VALIDATION_ENABLED = 'true';
  assert.equal((await request('preview_status')).body.firebase, 'connected');
  const before = clone(records.get('orders/TEST'));
  const prepared = await request('preview_start');
  assert.equal(prepared.status, 200);
  const previewId = prepared.body.orderId;
  assert.match(previewId, /^IZG-PREVIEW-/);
  assert.ok(records.has(`izigo_preview_orders/${previewId}`));
  assert.equal(records.has(`orders/${previewId}`), false, 'Fixture never enters the store order history');
  assert.equal((await request('create', { orderId: previewId })).status, 200);
  assert.equal(calls[calls.length - 1].body.destinatario.nome, 'All-Shop Teste API');
  assert.deepEqual(records.get('orders/TEST'), before);
  process.env.VERCEL_ENV = 'production';
  assert.equal((await request('load', { orderId: previewId })).status, 403);
} finally {
  if (previousVercelEnv === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = previousVercelEnv;
  if (previousValidation === undefined) delete process.env.IZIGO_PREVIEW_VALIDATION_ENABLED; else process.env.IZIGO_PREVIEW_VALIDATION_ENABLED = previousValidation;
}
// Review uses server data, and stale/unconfirmed requests never cross the network.
records.set('orders/REVIEW', { ...clone(originalOrder), shippingInfo: { ...originalOrder.shippingInfo, email: 'customer@example.test' } });
const beforeReview = calls.length;
assert.equal((await request('create', { orderId: 'REVIEW', confirmed: false })).status, 409);
const review = await request('prepare', { orderId: 'REVIEW' });
assert.equal(review.body.payload.destinatario.nome, originalOrder.shippingInfo.name);
assert.equal(review.body.payload.destinatario.email, undefined, 'No customer notification email in sandbox');
records.set('orders/REVIEW', { ...records.get('orders/REVIEW'), shippingInfo: { ...originalOrder.shippingInfo, street: 'Outra rua' } });
assert.equal((await request('create', { orderId: 'REVIEW', confirmed: true, confirmation: review.body.confirmation })).status, 409);
assert.equal(calls.length, beforeReview);
assert.equal((await request('create', { orderId: 'REVIEW' })).status, 200);
assert.equal(records.get('izigo_shipments/test_REVIEW').orderPath, 'orders/REVIEW');
assert.equal(records.get('orders/REVIEW').trackingNumber, undefined);

const createFixture = async (id: string, carrier = 'CTT') => {
  records.set(`orders/${id}`, clone(originalOrder));
  assert.equal((await request('create', { orderId: id, carrier })).status, 200);
  return `${currentMode}_${id}`;
};
const groupA = await createFixture('GROUP-A'), groupB = await createFixture('GROUP-B');
const dpd = await createFixture('GROUP-DPD', 'DPD');
const beforeInvalidBatch = calls.length;
assert.equal((await request('pickup_batch', { jobIds: [groupA, groupB] })).status, 400);
assert.equal((await request('pickup_batch', { jobIds: [groupA, groupA], pickupConfirmed: true })).status, 400);
assert.equal((await request('pickup_batch', { jobIds: ['live_OTHER'], pickupConfirmed: true })).status, 400);
assert.equal((await request('pickup_batch', { jobIds: [groupA, dpd], pickupConfirmed: true })).status, 409);
assert.equal((await request('pickup_batch', { jobIds: Array.from({ length: 51 }, (_, index) => `test_${index}`), pickupConfirmed: true })).status, 400);
records.set('orders/GROUP-B', { ...clone(originalOrder), status: 'Cancelado' });
assert.equal((await request('pickup_batch', { jobIds: [groupA, groupB], pickupConfirmed: true })).status, 409);
records.set('orders/GROUP-B', clone(originalOrder));
assert.equal(calls.length, beforeInvalidBatch);
const grouped = await request('pickup_batch', { jobIds: [groupA, groupB], pickupConfirmed: true, date: '2027-01-03' });
assert.equal(grouped.status, 200); assert.equal(grouped.body.count, 2);
assert.equal(calls.length, beforeInvalidBatch + 1, 'Only one provider request for both shipments');
assert.equal(calls[calls.length - 1].body.envios.length, 2);
assert.equal(calls[calls.length - 1].body.confirmar_recolha_repetida, undefined);
for (const id of [groupA, groupB]) assert.equal(records.get(`izigo_shipments/${id}`).shipment.numero_recolha, 'DEMO-PCK-GROUP');
assert.equal(records.get('orders/GROUP-A').status, 'Pago');
assert.equal(records.get('orders/GROUP-A').trackingNumber, undefined);
assert.equal((await request('pickup_batch', { jobIds: [groupA, groupB], pickupConfirmed: true })).status, 409);
assert.equal(calls.length, beforeInvalidBatch + 1);

const uncertainA = await createFixture('UNCERTAIN-A'), uncertainB = await createFixture('UNCERTAIN-B');
failure = new IzigoError(504, 'resultado_incerto', 'Unknown batch result', true);
assert.equal((await request('pickup_batch', { jobIds: [uncertainA, uncertainB], pickupConfirmed: true })).status, 504);
const afterUncertain = calls.length;
assert.equal(records.get(`izigo_shipments/${uncertainA}`).blocked, true);
assert.equal(records.get(`izigo_shipments/${uncertainB}`).blocked, true);
assert.equal((await request('pickup_batch', { jobIds: [uncertainA, uncertainB], pickupConfirmed: true })).status, 409);
assert.equal(calls.length, afterUncertain);
assert.ok([...records.entries()].some(([key, data]) => key.startsWith('izigo_pickups/') && data.state === 'uncertain'));

// Exercise live association ONLY with this injected provider, never a live key.
currentMode = 'live';
const liveJob = await createFixture('LIVE-ORDER');
const linked = clone(records.get('orders/LIVE-ORDER'));
assert.equal(linked.trackingProvider, 'IZIGO');
assert.equal(linked.izigoShipment.jobId, liveJob);
assert.match(linked.trackingNumber, /^LIVE-/);
assert.equal(linked.status, 'Pago');
assert.equal(linked.stockDeducted, undefined);
assert.equal((await request('cancel', { orderId: 'LIVE-ORDER' })).status, 200);
assert.equal(records.get('orders/LIVE-ORDER').trackingNumber, null);
assert.equal(records.get('orders/LIVE-ORDER').izigoShipment.state, 'anulado');
assert.equal((await request('create', { orderId: 'LIVE-ORDER' })).status, 200);
assert.notEqual(records.get('orders/LIVE-ORDER').trackingNumber, linked.trackingNumber, 'A replacement uses a new idempotent reference after cancellation');
assert.ok([...records.entries()].some(([id, data]) => id.startsWith(`izigo_shipments/${liveJob}__history_`) && data.archived && data.shipment.estado === 'anulado'));
const liveListing = await request('list');
assert.ok(liveListing.body.jobs.every((job: any) => job.id.startsWith('live_')));
assert.equal((await request('list', { cursor: 'test_REVIEW' })).status, 400);
currentMode = 'test';
for (let index = 0; index < 55; index++) records.set(`izigo_shipments/test_PAGE${String(index).padStart(3, '0')}`, { mode: 'test', source: 'order', orderId: `PAGE${index}` });
const firstPage = await request('list');
assert.equal(firstPage.body.jobs.length, 50); assert.ok(firstPage.body.nextCursor);
const secondPage = await request('list', { cursor: firstPage.body.nextCursor });
assert.ok(secondPage.body.jobs.length > 0);
assert.equal(new Set([...firstPage.body.jobs, ...secondPage.body.jobs].map(job => job.id)).size, firstPage.body.jobs.length + secondPage.body.jobs.length);
console.log('IziGO route auth, durable recovery and uncertain-operation protection passed.');
