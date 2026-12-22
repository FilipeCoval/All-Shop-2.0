import assert from 'node:assert/strict';
import { createInventoryHandler } from '../src/server/adminRoutes/inventory.js';

// No live database. Retry an in-memory transaction against concurrently changed fixtures.
const documents = new Map<string, any>();
let sequence = 0;
let concurrentChange: (() => void) | undefined;
const ref = (path: string) => ({ path, id: path.split('/').pop()! });
const snapshot = (reference: any) => ({ ...reference, ref: reference, exists: documents.has(reference.path), data: () => documents.get(reference.path) });
const querySnapshot = (query: any) => {
  const docs = [...documents].filter(([path, value]) => path.startsWith(query.name + '/') && (!query.field || value[query.field] === query.value)).map(([path]) => snapshot(ref(path)));
  return { docs, size: docs.length };
};
const database: any = {
  collection: (name: string) => ({ name, doc: (id = 'auto-' + (++sequence)) => ref(name + '/' + id), where: (field: string, operator: string, value: any) => ({ name, field, value }) }),
  runTransaction: async (body: (tx: any) => Promise<any>) => {
    const attempt = async () => {
      const writes: Array<() => void> = [];
      const result = await body({
        get: async (reference: any) => { assert.equal(writes.length, 0, 'No reads after writes'); return reference.path ? snapshot(reference) : querySnapshot(reference); },
        set: (reference: any, data: any) => writes.push(() => documents.set(reference.path, data)),
        create: (reference: any, data: any) => { assert.equal(documents.has(reference.path), false); writes.push(() => documents.set(reference.path, data)); },
        update: (reference: any, data: any) => { assert.ok(documents.has(reference.path)); writes.push(() => documents.set(reference.path, { ...documents.get(reference.path), ...data })); },
      });
      return { result, writes };
    };
    let transaction = await attempt();
    if (concurrentChange) { const change = concurrentChange; concurrentChange = undefined; change(); transaction = await attempt(); }
    transaction.writes.forEach(write => write());
    return transaction.result;
  },
};

const lotPath = 'products_inventory/WHITE';
const bluePath = 'products_inventory/BLUE';
const productPath = 'products_public/21';
const holdPath = 'stock_reservations/HOLD';
const white = { publicProductId: 21, variant: 'Branco', unitCost: 9, quantityBought: 2, quantitySold: 0, receiptStatus: 'RECEIVED', receivedAt: 'test-date', units: [{ id: 'W1', status: 'AVAILABLE' }, { id: 'W2', status: 'AVAILABLE' }] };
const blue = { ...white, variant: 'Azul', quantityBought: 1, units: [{ id: 'B1', status: 'AVAILABLE' }] };
const unrelated = { productId: 21, variantName: 'Azul', quantity: 1, kind: 'ORDER', expiresAt: Number.MAX_SAFE_INTEGER };
function seed() {
  documents.clear();
  documents.set(lotPath, white); documents.set(bluePath, blue);
  documents.set(productPath, { name: 'PLA', stock: 2, variants: [{ name: 'Branco', stock: 2 }, { name: 'Azul', stock: 0 }] });
  documents.set(holdPath, unrelated);
}
const actor = { uid: 'test-admin', email: 'admin@example.test' };
const handler = createInventoryHandler(async () => actor as any, () => database);
async function request(action: string) {
  let status = 200, json: any;
  const response = { setHeader() {}, status(code: number) { status = code; return this; }, json(value: unknown) { json = value; return this; } };
  await handler({ method: 'POST', headers: {}, body: { action, publicProductId: 21, lotId: 'WHITE', reason: 'Ainda não chegou ao armazém' } } as any, response as any);
  return { status, json };
}
const auditEntries = () => [...documents].filter(([key]) => key.startsWith('admin_audit_log/')).map(([,value]) => value);
seed();
assert.equal((await request('correct_lot_receipt')).status, 200);
assert.equal(documents.get(lotPath).receiptStatus, 'IN_TRANSIT');
assert.equal(documents.get(lotPath).receivedAt, null);
assert.equal(documents.get(lotPath).unitCost, 9);
assert.equal(documents.get(lotPath).quantitySold, 0);
assert.deepEqual(documents.get(lotPath).units, white.units.map(u => ({ ...u, status: 'IN_TRANSIT' })));
assert.deepEqual(documents.get(bluePath), blue);
assert.deepEqual(documents.get(holdPath), unrelated);
assert.deepEqual(documents.get(productPath).variants.map((v: any) => v.stock), [0, 0]);
assert.equal(auditEntries()[0].action, 'correct_lot_receipt');
assert.equal(auditEntries()[0].details.motivo, 'Ainda não chegou ao armazém');
assert.equal((await request('correct_lot_receipt')).status, 200);
assert.equal(auditEntries().length, 1, 'A repetição da correção não duplica o histórico');
assert.ok(auditEntries()[0].changes.some((entry: any) => entry.field === 'receiptStatus'));
assert.equal((await request('confirm_lot_received')).status, 200);
assert.equal(documents.get(lotPath).receiptStatus, 'RECEIVED');
assert.deepEqual(documents.get(lotPath).units, white.units);
assert.deepEqual(documents.get(productPath).variants.map((v: any) => v.stock), [2, 0]);
assert.equal(auditEntries()[1].action, 'confirm_lot_received');

seed();
concurrentChange = () => documents.set(holdPath, { ...unrelated, variantName: 'Branco' });
assert.equal((await request('correct_lot_receipt')).status, 409);
assert.deepEqual(documents.get(lotPath), white);
assert.equal(documents.get(holdPath).variantName, 'Branco');
assert.equal(auditEntries().length, 0);
seed();
documents.set(lotPath, { ...white, quantitySold: 1 });
assert.equal((await request('correct_lot_receipt')).status, 409);
assert.equal(documents.get(lotPath).quantitySold, 1);
assert.equal(auditEntries().length, 0);
console.log('Inventory receipt route: correction/restoration, audit and concurrent reservation guard passed.');

