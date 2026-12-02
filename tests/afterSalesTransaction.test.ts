import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { mutateAfterSales } from '../src/server/afterSales';
import { inventoryUnitCodeDocumentId } from '../src/server/inventoryIdentity';

// In-memory transactions only: no customer records, stock or accounts are changed.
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
const orderRef = ref('orders/legacy-document');
const actor = { uid: 'test-admin', email: 'admin@example.test' };
const timestamp = Timestamp.fromMillis(1796036400000);
function seed() {
  documents.clear();
  documents.set(orderRef.path, { id: 'AS-TEST', status: 'Entregue', total: 47, subtotal: 47, totalProductCost: 42.5, shippingInfo: { deliveryMethod: 'Pickup' }, items: [{ productId: 1, name: 'Relógio', selectedVariant: 'Preto', price: 47, quantity: 1, serialNumbers: ['OLD'] }] });
  documents.set('products_inventory/old-lot', { publicProductId: 1, name: 'Relógio', variant: 'Preto', quantityBought: 1, quantitySold: 1, purchasePrice: 42.5, receivedAt: timestamp, units: [{ id: 'OLD', status: 'SOLD', soldToOrder: 'AS-TEST' }] });
  documents.set('products_public/1', { stock: 0, name: 'Relógio', variants: [{ name: 'Preto', stock: 0 }] });
}
const mutate = (input: any, admin = actor) => mutateAfterSales(orderRef as any, { orderId: 'AS-TEST', ...input }, admin, database);
const createInput = { operationId: 'create-test-operation-001', operation: 'create', kind: 'EXCHANGE', reason: 'Ecrã partido', itemIndex: 0, unitIndex: 0 };
seed();
const created = await mutate(createInput);
const casePath = 'order_after_sales/' + created.caseId;
assert.equal(documents.get(casePath).orderId, 'AS-TEST', 'Legacy document IDs must not break case lookup');
assert.equal(documents.get(orderRef.path).afterSalesCount, 1);
assert.equal(documents.get('products_inventory/old-lot').receivedAt, timestamp);
assert.equal(documents.get('products_public/1').stock, 0);
const documentCount = documents.size;
assert.deepEqual(await mutate(createInput), { duplicate: true });
assert.equal(documents.size, documentCount, 'Retry must not create another case or audit');
await assert.rejects(mutate(createInput, { uid: 'different-admin', email: 'other@example.test' }), /já utilizada/);

const replace = { operationId: 'replace-test-operation-001', operation: 'replace', caseId: created.caseId, version: 1, source: 'DIRECT', serial: 'NEW', cost: 42, date: '2026-11-30', supplier: 'Fornecedor' };
await mutate(replace);
assert.equal(documents.get(casePath).money.length, 1);
assert.equal(documents.get(orderRef.path).afterSalesCount, 1);
assert.equal(documents.get(orderRef.path).afterSalesUnits[0].currentSerial, 'NEW');
assert.equal(documents.get(orderRef.path).totalProductCost, 42.5);
assert.equal(documents.get('products_public/1').stock, 0, 'Direct replacement never enters sellable stock');
assert.equal(documents.get('inventory_unit_codes/' + inventoryUnitCodeDocumentId('NEW')).lotId, 'replacement_replace-test-operation-001');
const afterReplacementCount = documents.size;
await mutate(replace);
assert.equal(documents.size, afterReplacementCount);
assert.equal(documents.get(casePath).money.length, 1, 'Lost response retry must not duplicate cost');

seed();
await mutate(createInput);
documents.set('inventory_unit_codes/' + inventoryUnitCodeDocumentId('NEW'), { lotId: 'elsewhere' });
await assert.rejects(mutate(replace), /já está registado/);
assert.equal(documents.get(casePath).money.length, 0, 'Duplicate index must roll back money, lot and order together');
assert.equal(documents.get(orderRef.path).afterSalesUnits[0].currentSerial, 'OLD');
assert.equal(documents.has('after_sales_operations/' + replace.operationId), false);

seed();
await mutate(createInput);
documents.set('products_inventory/free-lot', { publicProductId: 1, variant: 'Preto', quantityBought: 1, quantitySold: 0, purchasePrice: 42, units: [{ id: 'FREE', status: 'AVAILABLE' }] });
concurrentChange = () => documents.set('products_inventory/free-lot', { ...documents.get('products_inventory/free-lot'), quantitySold: 1, units: [{ id: 'FREE', status: 'SOLD', soldToOrder: 'ANOTHER-ORDER' }] });
await assert.rejects(mutate({ ...replace, source: 'STOCK', serial: 'FREE' }), /não está disponível/);
assert.equal(documents.get(casePath).money.length, 0, 'Retry must recheck the stock against a concurrent sale');
assert.equal(documents.has('after_sales_operations/' + replace.operationId), false);
assert.equal(documents.get('products_inventory/free-lot').units[0].soldToOrder, 'ANOTHER-ORDER');
console.log('After-sales transactions: legacy IDs, atomic writes, retries, serial collisions and concurrent sales passed.');
