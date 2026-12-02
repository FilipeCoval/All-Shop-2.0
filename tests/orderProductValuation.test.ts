import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculateOrderProductValuation, resolveOrderInventoryUnits } from '../src/domain/orderProductValuation';
import { planAfterSales } from '../src/server/afterSalesPlan';

const lot = {
  id: 'red-filament', publicProductId: 1795382330484, variant: 'Vermelho', quantityBought: 2,
  quantitySold: 1, purchasePrice: 9.67, cashbackStatus: 'RECEIVED', cashbackValue: 3.52,
  units: [
    { id: 'INT-44EDB633', serialNumber: '00460703E2', internalLabel: 'LABEL-RED', barcode: 'BARCODE-RED', status: 'SOLD', soldToOrder: 'AS-392988' },
    { id: 'INT-SECOND', serialNumber: 'SECOND-SN', status: 'AVAILABLE' },
  ],
};
const order = {
  id: 'AS-392988', status: 'Entregue', total: 12, totalProductCost: 9.67,
  shippingInfo: { deliveryMethod: 'Pickup' }, serialNumbersUsed: ['00460703E2'],
  items: [{ productId: lot.publicProductId, selectedVariant: 'Vermelho', price: 12, quantity: 1, unitIds: ['INT-44EDB633'], serialNumbers: ['00460703E2'] }],
};
const cents = (n: number) => Math.round(n * 100);
const original = JSON.stringify({ order, lot });
const result = calculateOrderProductValuation(order, [lot]);
assert.equal(result.cashbackReceived, 1.76, 'The lot total of 3.52 belongs to TWO rolls, not to both aliases of one roll.');
assert.equal(cents(result.netCost!), 791);
assert.equal(cents(12 - result.netCost!), 409);
assert.deepEqual(calculateOrderProductValuation(order, [lot], true), result, 'Order details and reports must agree.');
assert.equal(resolveOrderInventoryUnits(order, [lot]).units.length, 1);
assert.deepEqual(calculateOrderProductValuation(order, [{ ...lot, variant: 'Vermelho cereja' }]), result, 'Renaming a variant must not lose the recorded physical unit.');
assert.equal(JSON.stringify({ order, lot }), original, 'Valuation must not mutate orders or inventory.');

// Every representation of a physical unit must produce the same result.
for (const alias of ['INT-44EDB633', '00460703E2', 'LABEL-RED', 'BARCODE-RED', ' int-44edb633 ']) {
  const legacy = { ...order, serialNumbersUsed: [alias, alias], items: [{ ...order.items[0], unitIds: [alias], serialNumbers: [] }] };
  assert.deepEqual(calculateOrderProductValuation(legacy, [lot]), result);
}
const allAliases = { ...order, serialNumbersUsed: ['00460703E2', 'INT-44EDB633', 'LABEL-RED', 'BARCODE-RED'] };
assert.deepEqual(calculateOrderProductValuation(allAliases, [lot]), result);
const two = { ...order, total: 24, totalProductCost: 19.34, serialNumbersUsed: ['00460703E2', 'SECOND-SN'], items: [{ ...order.items[0], quantity: 2, unitIds: ['INT-44EDB633', 'INT-SECOND'], serialNumbers: ['00460703E2', 'SECOND-SN'] }] };
assert.equal(calculateOrderProductValuation(two, [lot]).cashbackReceived, 3.52);
assert.equal(cents(calculateOrderProductValuation(two, [lot]).netCost!), 1582);
assert.equal(cents(result.cashbackReceived + calculateOrderProductValuation({ ...order, serialNumbersUsed: ['SECOND-SN'], items: [{ ...order.items[0], unitIds: ['INT-SECOND'], serialNumbers: ['SECOND-SN'] }] }, [lot]).cashbackReceived), 352, 'Two one-roll orders consume the lot cashback once in total.');

// Packages are authoritative, even when the root summary repeats the items.
const packaged = { ...two, packages: [{ items: [order.items[0]] }, { items: [{ ...order.items[0], unitIds: ['INT-SECOND'], serialNumbers: ['SECOND-SN'] }] }] };
assert.deepEqual(calculateOrderProductValuation(packaged, [lot]), calculateOrderProductValuation(two, [lot]));
const excess = { ...order, serialNumbersUsed: ['00460703E2', 'SECOND-SN'] };
assert.equal(calculateOrderProductValuation(excess, [lot]).cashbackReceived, 1.76, 'Never attribute more units than ordered.');
assert.equal(calculateOrderProductValuation({ ...order, items: [{ ...order.items[0], isCustom: true, unitCost: 9.67 }] }, [lot]).cashbackReceived, 0);
for (const cashbackStatus of ['PENDING', 'REJECTED', 'NONE']) {
  assert.equal(calculateOrderProductValuation(order, [{ ...lot, cashbackStatus }]).cashbackReceived, 0);
}
const unknown = { ...order, serialNumbersUsed: ['UNKNOWN'], items: [{ ...order.items[0], unitIds: [], serialNumbers: [] }] };
assert.equal(calculateOrderProductValuation(unknown, [lot]).cashbackReceived, 0);
assert.equal(calculateOrderProductValuation(order, [lot, { ...lot, id: 'duplicate' }]).cashbackReceived, 0, 'Ambiguous aliases must not guess a lot.');

// Other products, variants and lots retain their own per-unit cashback.
const blueLot = { ...lot, id: 'blue', variant: 'Azul', purchasePrice: 10, cashbackValue: 2, units: [{ id: 'BLUE-ID', serialNumber: 'BLUE-SN' }] };
const mixed = { ...order, totalProductCost: 19.67, serialNumbersUsed: ['00460703E2', 'BLUE-SN'], items: [...order.items, { ...order.items[0], selectedVariant: 'Azul', unitIds: ['BLUE-ID'], serialNumbers: ['BLUE-SN'] }] };
assert.equal(cents(calculateOrderProductValuation(mixed, [lot, blueLot]).cashbackReceived), 276);
assert.equal(calculateOrderProductValuation({ ...order, totalProductCost: undefined }, [lot]).netCost, null, 'Details must not claim unconfirmed costs.');
assert.equal(cents(calculateOrderProductValuation({ ...order, totalProductCost: undefined }, [lot], true).netCost!), 791, 'Legacy cost estimation must deduplicate aliases too.');
const historical = { items: [{ productId: lot.publicProductId, quantity: 2, selectedVariant: 'Vermelho' }, { isCustom: true, quantity: 2, unitCost: 3 }] };
assert.equal(cents(calculateOrderProductValuation(historical, [lot], true).netCost!), 2182);

// After-sales must preserve a correct initial valuation, whichever alias was stored.
const afterSales = planAfterSales({ order: { ...order, serialNumbersUsed: ['INT-44EDB633'] }, lots: [lot], cases: [], products: [], reservations: [],
  input: { operation: 'create', kind: 'EXCHANGE', reason: 'Teste de valorização', itemIndex: 0, unitIndex: 0 },
  actor: 'test', now: '2026-12-02T12:00:00Z', operationId: 'valuation-test' });
assert.equal(afterSales.case.baseline.productCost, 7.91);
assert.equal(afterSales.case.baseline.profit, 4.09);

// Keep all live consumers on the same tested calculation.
for (const path of ['src/features/admin/AdminDetails.tsx', 'src/features/admin/AdminSections.tsx', 'src/server/afterSalesPlan.ts']) {
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  assert.ok(source.includes('calculateOrderProductValuation(order,'), path);
}
console.log('orderProductValuation tests passed: one physical roll, one cashback share.');
