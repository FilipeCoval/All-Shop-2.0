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
  collection: (collection: string) => ({ doc: (id: string) => doc(`${collection}/${id}`), limit: () => ({ get: async () => ({ empty: true }) }) }),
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
const handler = createShippingHandler({
  getDatabase: () => database as any, authenticate: async () => ({ uid: 'admin', email: 'admin@example.invalid' }),
  config: () => ({ mode: 'test', key: 'unused', baseUrl: 'https://unused.invalid' }),
  call: async (path, body) => {
    calls.push({ path, body: clone(body) });
    if (failure) { const error = failure; failure = null; throw error; }
    return { id: 'shipment-1', numero_envio: 'DEMO-1', estado: 'pendente', transportadora: 'CTT', referencia: (body as any)?.referencia, recolha: 'depois', numero_recolha: null, data_recolha: null, etiqueta_pdf: '/v1/etiqueta/shipment-1' };
  },
});
async function request(action: string, data = {}, selected = handler, method = 'POST') {
  const result = { status: 200, body: null as any };
  const response: any = { setHeader() {}, status(code: number) { result.status = code; return this; }, json(value: any) { result.body = value; return this; } };
  await selected({ method, headers: {}, body: { orderId: 'TEST', action, carrier: 'CTT', weight: 2, volumes: 1, ...data } } as any, response);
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
console.log('IziGO route auth, durable recovery and uncertain-operation protection passed.');
