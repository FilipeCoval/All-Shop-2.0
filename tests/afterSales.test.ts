import assert from 'node:assert/strict';
import { planAfterSales } from '../src/server/afterSalesPlan';
import { afterSalesTotals, afterSalesPeriod, afterSalesImpact } from '../src/domain/afterSales';
import { inventoryLotPhysicalQuantity } from '../src/domain/inventoryReceipt';
import { buildReportTimeline } from '../src/features/admin/reportTimeline';
import { readFileSync } from 'node:fs';
import { Timestamp } from 'firebase-admin/firestore';

const now = '2026-11-30T12:00:00.000Z';
const originalOrder = { id: 'AS-TEST', status: 'Entregue', total: 47, subtotal: 47, totalProductCost: 42.5, shippingInfo: { deliveryMethod: 'Pickup' }, serialNumbersUsed: ['WATCH-OLD'], items: [{ productId: 1, name: 'Relógio', selectedVariant: 'Preto', quantity: 1, price: 47, serialNumbers: ['WATCH-OLD'] }] };
const originalLot = { id: 'old-lot', publicProductId: 1, variant: 'Preto', quantityBought: 1, quantitySold: 1, purchasePrice: 42.5, units: [{ id: 'WATCH-OLD', status: 'SOLD', soldToOrder: 'AS-TEST' }] };
const product = { id: 1, name: 'Relógio', variants: [{ name: 'Preto', stock: 0 }] };
let context: any;
let sequence = 0;
function reset(order = originalOrder, lots: any[] = [originalLot]) {
  context = structuredClone({ order, cases: [], lots, reservations: [], products: [product], actor: 'admin-test', now });
}
function execute(input: any, at = now) {
  const record = context.cases[context.cases.length - 1];
  const plan = planAfterSales({ ...context, now: at, input: { caseId: record?.id, version: record?.version, ...input }, operationId: 'test-operation-' + (++sequence) });
  context.cases = [...context.cases.filter((entry: any) => entry.id !== plan.case.id), plan.case];
  context.lots = [...context.lots.filter((lot: any) => !plan.changedLots.some((changed) => changed.id === lot.id)), ...plan.changedLots];
  context.order.afterSalesUnits = plan.publicUnits;
  return plan;
}
const create = () => execute({ operation: 'create', kind: 'EXCHANGE', reason: 'Ecrã partido na entrega', itemIndex: 0, unitIndex: 0 });
reset();
const first = create();
assert.equal(first.case.baseline.profit, 4.5);
assert.equal(inventoryLotPhysicalQuantity(context.lots[0]), 0, 'opening must not restock a faulty watch');
assert.equal(context.lots[0].units[0].status, 'SOLD');
assert.throws(create, /já tem um processo/);
const pending = execute({ operation: 'money', kind: 'SUPPLIER_REFUND', amount: '42,50', status: 'PENDING', note: 'Reembolso após devolução', date: '2026-11-30' });
assert.deepEqual(afterSalesTotals(context.cases), { confirmed: 0, pendingCredits: 42.5, pendingCosts: 0 });
const refundId = pending.case.money[0].id;
execute({ operation: 'replace', source: 'DIRECT', serial: 'WATCH-NEW', cost: '42,00', date: '2026-11-30', supplier: 'Fornecedor' });
assert.equal(context.order.afterSalesUnits[0].currentSerial, 'WATCH-NEW');
assert.equal(context.lots.reduce((sum: number, lot: any) => sum + inventoryLotPhysicalQuantity(lot), 0), 0);
assert.equal(context.cases[0].baseline.profit + afterSalesTotals(context.cases).confirmed, -37.5);
assert.equal(context.order.total, 47);
assert.deepEqual(context.order.serialNumbersUsed, ['WATCH-OLD'], 'original fulfillment remains traceable');
assert.throws(() => execute({ operation: 'replace', source: 'DIRECT', serial: 'WATCH-THIRD', cost: 42, date: '2026-11-30' }), /já foi registada/);
execute({ operation: 'money', kind: 'RETURN_SHIPPING', amount: 12, date: '2026-11-30', status: 'CONFIRMED', note: 'Cliente para Alemanha' });
assert.equal(context.cases[0].baseline.profit + afterSalesTotals(context.cases).confirmed, -49.5);
execute({ operation: 'update', unitState: 'SENT_TO_SUPPLIER', tracking: 'RETURN123', notes: 'Enviado ao fornecedor' });
assert.throws(() => execute({ operation: 'close', note: 'Processo concluído' }), /pendentes/);
execute({ operation: 'settle', entryId: refundId, date: '2026-12-02' }, '2026-12-02T12:00:00Z');
assert.equal(context.cases[0].baseline.profit + afterSalesTotals(context.cases).confirmed, -7);
assert.equal(afterSalesPeriod(context.cases, 2026, 10).reduce((sum, item) => sum + afterSalesImpact(item), 0), -54);
assert.equal(afterSalesPeriod(context.cases, 2026, 11).reduce((sum, item) => sum + afterSalesImpact(item), 0), 42.5);
assert.equal(afterSalesTotals(context.cases).pendingCredits, 0);
assert.throws(() => execute({ operation: 'settle', entryId: refundId, date: '2026-12-02' }), /já não está pendente/);
execute({ operation: 'close', note: 'Substituído e fornecedor reembolsou' });
assert.throws(() => execute({ operation: 'money', kind: 'OTHER_COST', amount: 3 }), /Reabra/);
execute({ operation: 'reopen', note: 'Correção do valor dos portes' });
const postage = context.cases[0].money.find((entry: any) => entry.kind === 'RETURN_SHIPPING');
execute({ operation: 'reverse', entryId: postage.id, date: '2026-12-03', note: 'Valor introduzido incorretamente' }, '2026-12-03T12:00:00Z');
assert.equal(afterSalesPeriod(context.cases, 2026, 10).reduce((sum, item) => sum + afterSalesImpact(item), 0), -54, 'later reversal must not rewrite November');
assert.equal(afterSalesPeriod(context.cases, 2026, 11).reduce((sum, item) => sum + afterSalesImpact(item), 0), 54.5);
assert.throws(() => execute({ operation: 'reverse', entryId: postage.id, note: 'Duplicado' }), /não pode ser estornado/);
assert.throws(() => execute({ operation: 'reverse', entryId: context.cases[0].money.find((entry: any) => entry.automatic).id, note: 'Apagar compra' }), /não pode ser estornado/);
assert.throws(() => execute({ operation: 'update', version: 1, unitState: 'RECEIVED' }), /outra pessoa/);
assert.ok(!JSON.stringify(context.cases).includes('undefined'));

// Inspected, non-faulty returns are the only path to available stock.
reset();
create();
assert.throws(() => execute({ operation: 'update', unitState: 'RETURNED_TO_STOCK' }), /inspeção/);
assert.throws(() => execute({ operation: 'restock', inspected: true, note: 'Revenda segura', date: '2026-11-30' }), /receção/);
execute({ operation: 'update', unitState: 'RECEIVED' });
assert.throws(() => execute({ operation: 'close', note: 'Processo concluído' }), /entregar aos correios/);
execute({ operation: 'restock', inspected: true, note: 'Inspecionado sem danos', date: '2026-11-30' });
assert.equal(inventoryLotPhysicalQuantity(context.lots[0]), 1);
assert.equal(context.lots[0].units[0].soldToOrder, '');
assert.equal(afterSalesTotals(context.cases).confirmed, 42.5);
assert.equal(context.order.afterSalesUnits[0].currentSerial, '');
assert.throws(() => execute({ operation: 'restock', inspected: true, note: 'Segunda tentativa' }), /receção/);
// After inspection and a subsequent legitimate sale, the unit can have new after-sales.
const resold = { ...context.lots[0], units: [{ ...context.lots[0].units[0], status: 'SOLD', soldToOrder: 'AS-TEST' }], quantitySold: 1 };
reset(originalOrder, [resold]);
create();
const timestamp = Timestamp.fromDate(new Date(now));
reset();
context.lots[0].receivedAt = timestamp;
create();
assert.equal(context.lots[0].receivedAt, timestamp, 'Firestore timestamp objects must not become plain maps.');

// Stock replacements consume one available physical unit; reservations cannot be bypassed.
const freeLot = { id: 'new-lot', publicProductId: 1, variant: 'Preto', quantityBought: 1, quantitySold: 0, purchasePrice: 42, units: [{ id: 'STOCK-NEW', status: 'AVAILABLE' }] };
reset(originalOrder, [originalLot, freeLot]);
create();
context.reservations = [{ productId: 1, variantName: 'Preto', quantity: 1, expiresAt: Date.now() + 60000 }];
assert.throws(() => execute({ operation: 'replace', source: 'STOCK', serial: 'STOCK-NEW', date: '2026-11-30' }), /reservado/);
context.reservations = [];
execute({ operation: 'replace', source: 'STOCK', serial: 'STOCK-NEW', date: '2026-11-30' });
assert.equal(context.lots.find((lot: any) => lot.id === 'new-lot').quantitySold, 1);
assert.equal(context.cases[0].replacement.cost, 42);
assert.equal(inventoryLotPhysicalQuantity(context.lots.find((lot: any) => lot.id === 'old-lot')), 0);

// Invalid input, duplicate serials, ownership and immutable original valuation.
reset(originalOrder, [originalLot, freeLot]); create();
assert.throws(() => execute({ operation: 'replace', source: 'DIRECT', serial: 'STOCK-NEW', cost: 42, date: '2026-11-30' }), /único/);
assert.throws(() => execute({ operation: 'money', kind: 'OTHER_COST', amount: -1, date: '2026-11-30', status: 'CONFIRMED', note: 'Erro' }), /valor válido/);
assert.throws(() => execute({ operation: 'money', kind: 'OTHER_COST', amount: 5, date: '2026-02-31', status: 'CONFIRMED', note: 'Erro' }), /data válida/);
assert.throws(() => execute({ operation: 'money', kind: 'OTHER_COST', amount: 5, date: '2026-12-31', status: 'CONFIRMED', note: 'Erro' }), /data válida/);
assert.throws(() => execute({ operation: 'money', kind: 'OTHER_COST', amount: 5, date: '2026-11-30', status: 'CONFIRMED', note: 'Erro', reference: 'javascript:alert(1)' }), /https/);
assert.equal(context.cases[0].baseline.productCost, 42.5);
reset(originalOrder, [{ ...originalLot, units: [{ id: 'WATCH-OLD', status: 'SOLD', soldToOrder: 'OTHER' }] }]);
assert.throws(create, /não está vendido/);
reset({ ...originalOrder, status: 'Pendente' }); assert.throws(create, /expedida/);
reset({ ...originalOrder, totalProductCost: undefined } as any); assert.throws(create, /custo original/);

// Multi-item packages isolate the unit; financial movements do not count as orders in charts.
reset({ ...originalOrder, packages: [{ items: originalOrder.items }, { items: [{ ...originalOrder.items[0], productId: 2, serialNumbers: ['OTHER-SN'] }] }] } as any);
create();
assert.equal(context.order.packages[1].items[0].serialNumbers[0], 'OTHER-SN');
const timeline = buildReportTimeline([{ date: new Date('2026-12-02T12:00:00'), revenue: 0, profit: 42.5, orderCount: 0 }], 2026, 11, ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']);
assert.equal(timeline[1].orders, 0);
assert.equal(timeline[1].profit, 42.5);

// Private ledger is accessible exclusively via the authenticated admin endpoint.
const route = readFileSync(new URL('../src/server/adminRoutes/orders.ts', import.meta.url), 'utf8');
assert.ok(route.indexOf('await requireAdmin(request)') < route.indexOf("action === 'after_sales_list'"));
const server = readFileSync(new URL('../src/server/afterSales.ts', import.meta.url), 'utf8');
assert.ok(server.includes("tx.get(receiptRef)") && server.includes('orderPath !== orderRef.path'));
assert.ok(server.includes("collection('order_after_sales')"));
assert.ok(!server.includes('notes: result.summary'), 'private costs must not leak via customer-readable status history');
console.log('After-sales: real watch scenario, stock, refunds, reversal dates, concurrency, privacy and validation passed.');
