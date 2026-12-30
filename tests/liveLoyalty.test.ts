import assert from 'node:assert/strict';
import type { AfterSalesCase } from '../src/domain/afterSales';
import { captureLoyaltyAfterSalesBasis, reconcileAfterSales, assessLoyaltyOrder, assessLoyaltyOrders, computeLoyaltyProjection, publicLoyaltyProgress, type LoyaltyOrder, type LoyaltyLot } from '../src/domain/liveLoyalty';
import { ambassadorContribution } from '../src/domain/ambassadorContribution';
import { calculateCampaignMargin } from '../src/domain/liveCampaignMargin';
import type { InventoryLot } from '../src/features/admin/adminTypes';

const now = Date.parse('2027-01-27T12:00:00Z');
const order: LoyaltyOrder = { id: 'AS-1', date: '2027-01-01T00:00:00Z', userId: 'customer', status: 'Entregue', total: 60, shippingCost: 5, storeShippingCost: 6, totalProductCost: 31,
  statusHistory: [{status: 'Entregue', date: '2027-01-10T12:00:00Z'}], shippingInfo: {deliveryMethod: 'Shipping'}, items: [{ productId: 1, quantity: 1, unitIds: ['u1'], serialNumbers: ['SN1'] }] };
const lots: LoyaltyLot[] = [{ id: 'lot1', publicProductId: 1, purchasePrice: 31, quantityBought: 1, cashbackStatus: 'RECEIVED', cashbackValue: 1, units: [{ id: 'u1', serialNumber: 'SN1', status: 'SOLD', soldToOrder: '#AS-1' }] }];
const eligible = assessLoyaltyOrder(order, lots, [], now);
assert.equal(eligible.state, 'eligible');
assert.equal(eligible.paidCents, 5500); // discounts are already represented in total
assert.equal(eligible.productCostCents, 3000); // alias doesn't count cashback twice
assert.equal(eligible.contributionCents, 2400);
assert.equal(eligible.commissionCents, null); // No trusted Mestre/ambassador eligibility at sale.
assert.equal(eligible.shippingNeedsConfirmation, true);
assert.deepEqual(eligible.lotIds, ['lot1']);
assert.equal(assessLoyaltyOrder(order, [{...lots[0], cashbackStatus: 'PENDING'}], [], now).contributionCents, 2300);
assert.equal(assessLoyaltyOrder({...order, status: 'Pendente'}, lots, [], now).state, 'waiting');
assert.equal(assessLoyaltyOrder({...order, status: 'Cancelado'}, lots, [], now).state, 'excluded');
assert.equal(assessLoyaltyOrder({...order, status: 'Devolvido'}, lots, [], now).state, 'excluded');
assert.equal(assessLoyaltyOrder({...order, statusHistory: []}, lots, [], now).state, 'review');
assert.equal(assessLoyaltyOrder(order, lots, [], Date.parse('2027-01-23T12:00:00Z')).state, 'waiting');
assert.equal(assessLoyaltyOrder({...order, storeShippingCost: undefined}, lots, [], now).contributionCents, null);
assert.equal(assessLoyaltyOrder({...order, totalProductCost: 0}, lots, [], now).state, 'review');
assert.equal(assessLoyaltyOrder({...order, userId: null}, lots, [], now).state, 'review');
assert.equal(assessLoyaltyOrder(order, [{...lots[0], units: [{...lots[0].units![0], soldToOrder: 'AS-other'}]}], [], now).state, 'review');
assert.equal(assessLoyaltyOrder({...order, afterSalesCount: 1}, lots, [], now).state, 'review');
assert.equal(assessLoyaltyOrder({...order, amendmentPayment: {paidAmount: 60, due: 1, refundDue: 0}}, lots, [], now).state, 'review');
assert.equal(assessLoyaltyOrder({...order, total: 36.1}, lots, [], now).commissionCents, null); // not an entitlement
assert(assessLoyaltyOrders([order, {...order, id: '#AS-1'}], lots, [], now).every(row => row.state === 'review'));
assert.equal(computeLoyaltyProjection('Ouro', Array.from({length: 13}, () => eligible)).tier, 'Platina');
assert.equal(computeLoyaltyProjection('Ouro', Array.from({length: 25}, () => eligible)).tier, 'Diamante');
assert.equal(computeLoyaltyProjection('Ouro', Array.from({length: 42}, () => eligible)).tier, 'Mestre');
assert.equal(computeLoyaltyProjection('Ouro', []).tier, 'Ouro');
for (const date of ['2026-12-31T23:59:59.999Z', '2026-12-01', undefined, 'invalid', '2027-02-01']) {
  const historical = assessLoyaltyOrder({...order, date}, lots, [], now);
  assert.equal(historical.state, 'excluded');
  assert.equal(historical.outsideProgram, true);
  assert.equal(historical.contributionCents, null);
  assert.equal(historical.commissionCents, null);
  assert.equal(computeLoyaltyProjection('Ouro', Array.from({length: 100},()=>historical)).tier, 'Ouro');
}
assert.equal(assessLoyaltyOrder(order, lots, [], Date.parse('2026-12-31T23:59:59Z')).state, 'excluded');
assert.equal(assessLoyaltyOrder({...order, date: '2026-12-31T23:59:59Z'}, lots, [], now).state, 'excluded', 'delivery in 2027 cannot qualify an older order');
assert(assessLoyaltyOrders([{...order, date: '2026-12-31'}, {...order, id: '#AS-1', date: '2026-12-31'}], lots, [], now).every(row => row.outsideProgram && row.state === 'excluded'));
assert.deepEqual(Object.keys(publicLoyaltyProgress([eligible], 'Bronze')).sort(), ['confirmedOrders','nextTier','progress','projectedTier']);
assert.equal(ambassadorContribution({productsPaidCents: 5000, shippingPaidCents: 500, productCostCents: 6000, storeShippingCostCents: 600}).status, 'ready');
assert.equal(ambassadorContribution({productsPaidCents: 5000, shippingPaidCents: null, productCostCents: 3000, storeShippingCostCents: 600}).status, 'pending');

const catalogLot: InventoryLot = { id: 'stock', name: 'PLA', publicProductId: 3, variant: 'Branco', quantityBought: 10, quantitySold: 1, purchasePrice: 8, cashbackValue: 10, cashbackStatus: 'RECEIVED' };
const choice = { key: '3:Branco', productId: 3, label: 'PLA Branco', variant: 'Branco', price: 1200 };
const margin = calculateCampaignMargin(choice, [catalogLot], 2, '', { kind: 'percent', value: 10, cap: 500 }, true, null, {mestreBuyer:true,mestreAmbassador:true});
assert(!margin.error);
if (!margin.error) {
  assert.equal(margin.cost, 1400);
  assert.equal(margin.before.contribution, 1000);
  assert.equal(margin.after.contribution, 760);
  assert.equal(margin.after.reward, 30); // 22c personal + 8c contribution commission
  assert.equal(margin.after.remaining, 730);
}
const normal = calculateCampaignMargin(choice, [catalogLot], 2, '', {kind:'percent',value:10,cap:500}, true, null);
assert(!normal.error && normal.after.reward === 0);
const personal = calculateCampaignMargin(choice, [catalogLot], 2, '', {kind:'percent',value:10,cap:500}, true, null, {mestreBuyer:true,mestreAmbassador:false});
assert(!personal.error && personal.after.reward === 22);
const ambassador = calculateCampaignMargin(choice, [catalogLot], 2, '', {kind:'percent',value:10,cap:500}, true, null, {mestreBuyer:false,mestreAmbassador:true});
assert(!ambassador.error && ambassador.after.reward === 8);
assert(calculateCampaignMargin(choice, [catalogLot], 10, '', {kind: 'fixed', value: 1, cap: 0}, true, null).error);
assert(calculateCampaignMargin(choice, [{...catalogLot, receiptStatus: 'IN_TRANSIT'}], 1, '', {kind: 'fixed', value: 1, cap: 0}, true, null).error);
assert(calculateCampaignMargin(choice, [catalogLot], 1, '', {kind: 'fixed', value: 1, cap: 0}, false, null).error);
console.log('Live loyalty: actual costs, aliases, duplicate orders, 14 days, refunds, tiers, private projection and campaign margins passed.');

// A partial refund is based on the original sale, even after the unit leaves that order.
const basis=captureLoyaltyAfterSalesBasis(order,lots,now)!;
assert.equal(basis.netCostCents,3000);
const refundCase:AfterSalesCase={
  id:'case-1',orderId:'AS-1',version:3,state:'CLOSED',kind:'REFUND',reason:'Refund fixture',itemIndex:0,unitIndex:0,productId:1,name:'Fixture',variant:'',originalSerial:'SN1',originalUnitId:'u1',originalLotId:'lot1',originalCost:31,unitState:'NO_RETURN',tracking:'',notes:'',createdAt:'2027-01-26T00:00:00Z',createdBy:'admin',updatedAt:'2027-01-26T00:00:00Z',
  loyaltyBasis:basis,baseline:{revenue:55,productCost:30,shippingExpense:1,profit:24},history:[],
  money:[{id:'r1',kind:'CUSTOMER_REFUND',amount:10,date:'2027-01-26',status:'CONFIRMED',note:'Partial refund',reference:'',createdAt:'2027-01-26T00:00:00Z',createdBy:'admin'}],
};
const after={...order,afterSalesCount:1};
const partial=assessLoyaltyOrder(after,lots,[refundCase],now);
assert.equal(partial.state,'eligible');assert.equal(partial.paidCents,4500);assert.equal(partial.contributionCents,1400);
assert.equal(assessLoyaltyOrder(after,lots,[{...refundCase,state:'OPEN'}],now).state,'review');
assert.equal(assessLoyaltyOrder(after,lots,[{...refundCase,loyaltyBasis:undefined}],now).state,'review');
assert.equal(assessLoyaltyOrder({...after,total:61},lots,[refundCase],now).state,'review');
const reversed={...refundCase,money:[{...refundCase.money[0],reversedBy:'r2'},{...refundCase.money[0],id:'r2',reversalOf:'r1'}]};
assert.equal(assessLoyaltyOrder(after,lots,[reversed],now).contributionCents,2400);
const full={...refundCase,money:[{...refundCase.money[0],amount:60}]};
assert.equal(assessLoyaltyOrder(after,lots,[full],now).state,'excluded');
assert.equal(reconcileAfterSales(after,[full])?.full,true);
const recovered={...refundCase,unitState:'RETURNED_TO_STOCK' as const,money:[...refundCase.money,{...refundCase.money[0],id:'stock',kind:'STOCK_RECOVERY' as const,amount:30}]};
assert.equal(assessLoyaltyOrder(after,[],[recovered],now).contributionCents,4400);
assert.equal(assessLoyaltyOrder(after,[],[{...refundCase,money:[{...refundCase.money[0],status:'PENDING'}]}],now).state,'review');
assert.equal(reconcileAfterSales({...after,total:0,shippingCost:0},[{...refundCase,money:[]}])?.full,true);
console.log('After-sales reconciliation: partial, full, corrected, recovered stock and pending movements passed.');
