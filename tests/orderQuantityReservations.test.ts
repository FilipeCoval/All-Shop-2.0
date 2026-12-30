import { couponSharingEnabled, couponHolderAllowed, couponAvailable } from '../src/domain/couponPolicy';
import assert from 'node:assert/strict';
import { createFinalizeOrderHandler } from '../api/finalize-order';
import { orderQuantityHolds, prepareQuantityRelease, applyQuantityRelease, reduceOrderHolds } from '../src/server/orderQuantityReservations';
import { planStoredOrderFulfillment } from '../src/server/orderFulfillment';
import { planReleasePendingSerials, releasePendingSerials } from '../src/server/releasePendingSerials';
import { projectPublicStock } from '../src/server/stockProjection';
import { isExpiredCartReservation } from '../src/server/expireCartReservations';

const documents = new Map<string, any>();
let sequence = 0, notices = 0, telegramNotices = 0;
let conflict: (() => void) | undefined;
const ref = (path: string) => ({ path, id: path.split('/').pop()! });
const snapshot = (r: any) => ({ id: r.id, ref: r, exists: documents.has(r.path), data: () => structuredClone(documents.get(r.path)) });
const query = (name: string, conditions: any[] = [], limit = Infinity): any => ({
 name, conditions, max: limit,
 where: (field: string, op: string, value: any) => query(name, [...conditions, [field, op, value]], limit),
 limit: (n: number) => query(name, conditions, n), doc: (id = `auto-${++sequence}`) => ref(`${name}/${id}`),
});
const database: any = {
 collection: (name: string) => query(name),
 runTransaction: async (body: any) => {
  const attempt = async () => {
   const writes: (()=>void)[] = [];
   const result = await body({
    get: async (q: any) => {
     assert.equal(writes.length, 0, 'Firestore forbids reads after writes');
     if(q.path) return snapshot(q);
     const docs=[...documents].filter(([p,v])=>p.startsWith(q.name+'/') && q.conditions.every(([field,op,value]:any)=>op==='==' ? v[field]===value : op==='in' ? value.includes(v[field]) : false)).slice(0,q.max).map(([p])=>snapshot(ref(p)));
     return {docs,empty:!docs.length,size:docs.length};
    },
    set: (r:any,d:any)=>writes.push(()=>documents.set(r.path,d)),
    update: (r:any,d:any)=>{assert.ok(documents.has(r.path));writes.push(()=>documents.set(r.path,{...documents.get(r.path),...d}));},
    delete: (r:any)=>writes.push(()=>documents.delete(r.path)),
   });
   return {result,writes};
  };
  let a=await attempt();
  if(conflict){const c=conflict;conflict=undefined;c();a=await attempt();}
  a.writes.forEach(w=>w());return a.result;
 }
};
function seed() {
 documents.clear(); notices=0; telegramNotices=0;
 documents.set('products_public/6',{name:'TV Box',price:59.49,stock:3});
 documents.set('products_inventory/lot',{publicProductId:6,quantityBought:3,quantitySold:0,purchasePrice:40,units:['6115','6104','8978'].map(s=>({id:s,serialNumber:s,status:'AVAILABLE'}))});
}
let actingUser = 'customer';
const identify:any=async()=>({userId:actingUser,ownerKey:'user:'+actingUser,email:actingUser+'@example.test'});
const notify:any=async()=>{notices++;};
const notifyTelegram=async(order: Record<string, any>)=>{
 assert.deepEqual(order.items,documents.get(`orders/${order.id}`)?.items,'O Telegram recebe apenas artigos já gravados pelo servidor');
 telegramNotices++;
 return {sent:true,skipped:false};
};
const checkout=createFinalizeOrderHandler(database,identify,notify,notifyTelegram);
const call=async(id='AS-123456',quantity=1,extra:any={})=>{
 let code=0,payload:any;
 await checkout({method:'POST',body:{idempotencyKey:id,items:[{productId:6,quantity}],shippingInfo:{name:'Test',email:'customer@example.test',phone:'000000000',deliveryMethod:'Pickup'},...extra}} as any,{status:(c:number)=>{code=c;return {json:(p:any)=>{payload=p;}};}} as any);
 return {code,payload};
};
seed();
const before=structuredClone(documents.get('products_inventory/lot'));
assert.equal((await call()).code,200);
assert.equal(documents.get('orders/AS-123456').status,'Processamento','A confirmed website order is not a paid order');
assert.equal(notices,1,'Admin notification does not depend on a customer sending a message');
assert.equal(telegramNotices,1,'Store Telegram notification is dispatched at website confirmation');
const receiptPath = 'loyalty_checkout_receipts_v1/AS-123456';
const receipt = documents.get(receiptPath);
assert.equal(receipt.userId, 'customer');
assert.equal(receipt.productsCents, 5949);
assert.equal(receipt.shippingCents, 0);
assert.equal(receipt.totalCents, 5949);
assert.deepEqual(receipt.items, [{productId: 6, selectedVariant: '', quantity: 1, unitPriceCents: 5949}]);
assert.equal(documents.get('orders/AS-123456').stockDeducted,false);
assert.equal(documents.get('orders/AS-123456').stockReservationMode,'QUANTITY');
assert.equal(documents.get('products_inventory/lot').quantitySold,0);
assert.deepEqual(documents.get('products_inventory/lot').units,before.units,'Checkout must never pick or sell a serial');
assert.equal(documents.get('products_public/6').stock,2);
assert.equal(documents.get('products_inventory/lot').reserved,1);
const firstHold=[...documents].find(([p])=>p.startsWith('stock_reservations/'))!;
assert.equal(isExpiredCartReservation(firstHold[0].split('/')[1],firstHold[1],Date.now()+1000*60*60*24),false,'Cart expiry cannot release an order');
const count=documents.size;
assert.equal((await call()).code,200);assert.deepEqual(documents.get(receiptPath), receipt);assert.equal(documents.size,count);assert.equal(notices,1);assert.equal(telegramNotices,1);
assert.equal((await call('AS-654321',2)).code,200);
assert.equal(documents.get('products_public/6').stock,0);
assert.equal((await call('AS-222222')).code,409,'Other reserved quantities cannot be resold');
assert.equal(telegramNotices,2,'Tentativas rejeitadas não enviam avisos');

const lot={id:'lot',...documents.get('products_inventory/lot')};
const plan=planStoredOrderFulfillment({orderId:'AS-123456',orderItems:[{productId:6,quantity:1}],lots:[lot],serialNumbers:['8978'],stockDeducted:false,stockReservationMode:'QUANTITY',fulfilledAt:'2026-12-01'});
assert.equal(plan.updatedLots[0].units?.find(u=>u.id==='8978')?.soldToOrder,'AS-123456','Choose the packed unit, not the first one');
assert.equal(plan.updatedLots[0].units?.find(u=>u.id==='6115')?.status,'AVAILABLE');
assert.equal(plan.updatedLots[0].quantitySold,1);
const otherHolds=[...documents].filter(([p,v])=>p.startsWith('stock_reservations/')&&v.orderId!=='AS-123456').map(([,v])=>v);
assert.equal(projectPublicStock(6,{},plan.updatedLots,otherHolds).stock,0,'Fulfillment removes its hold and deducts once');
assert.throws(()=>planStoredOrderFulfillment({orderId:'AS-654321',orderItems:[{productId:6,quantity:1}],lots:plan.updatedLots,serialNumbers:['8978'],stockDeducted:false,stockReservationMode:'QUANTITY',fulfilledAt:'2026-12-01'}),/não está disponível/);
await database.runTransaction(async(tx:any)=>{const contexts=await prepareQuantityRelease(tx,database,'AS-654321',[{productId:6,quantity:1}]);applyQuantityRelease(tx,database,contexts);});
assert.equal(documents.get('products_public/6').stock,1);
assert.equal(documents.get('products_inventory/lot').reserved,2);
await database.runTransaction(async(tx:any)=>{const contexts=await prepareQuantityRelease(tx,database,'AS-654321',[{productId:6,quantity:1}]);applyQuantityRelease(tx,database,contexts);});
assert.equal(documents.get('products_public/6').stock,2);
assert.deepEqual(documents.get('products_inventory/lot').units,before.units,'Cancellation of quantity-only holds must not touch units');
assert.throws(()=>reduceOrderHolds([firstHold[1]],'WRONG-ORDER',[{productId:6,quantity:1}]),/reserva/);
const grouped=orderQuantityHolds('AS-V',[{productId:7,quantity:1,selectedVariant:'Preto'},{productId:7,quantity:2,selectedVariant:'preto'},{productId:7,quantity:1,selectedVariant:'Branco'}]);
assert.deepEqual(grouped.map(h=>h.quantity),[3,1]);assert.notEqual(grouped[0].id,grouped[1].id);

seed();
documents.set('orders/AS-123456', {id: 'AS-123456', userId: 'customer', total: 1});
assert.equal((await call()).payload.alreadyFinalized, true);
assert.equal(documents.has(receiptPath), false, 'An existing order cannot manufacture a trusted checkout receipt');
// Finalized guest orders must never be returned to a different session.
seed();
documents.set('orders/AS-123456', {id:'AS-123456',userId:null,ownerKey:'guest:other',total:1});
assert.equal((await call()).code,409);
documents.set('orders/AS-123456', {id:'AS-123456',userId:null,total:1});
assert.equal((await call()).code,409);
seed();
const guestHandler = (ownerKey:string) => createFinalizeOrderHandler(database,async()=>({userId:null,ownerKey,guestToken:'fixture-token-not-real',email:null,emailVerified:false}),notify,notifyTelegram);
const guestCall=async(ownerKey:string)=>{
 let code=0,payload:any;
 await guestHandler(ownerKey)({method:'POST',body:{idempotencyKey:'AS-123456',items:[{productId:6,quantity:1}],shippingInfo:{name:'Guest fixture',email:'guest@example.invalid',phone:'000000000',deliveryMethod:'Pickup'}}} as any,{status:(c:number)=>{code=c;return {json:(p:any)=>{payload=p;}};}} as any);
 return {code,payload};
};
assert.equal((await guestCall('guest:original')).code,200);
assert.equal(documents.get('orders/AS-123456').ownerKey,'guest:original');
const guestRetry=await guestCall('guest:original');
assert.equal(guestRetry.code,200);
assert.equal(guestRetry.payload.alreadyFinalized,true);
assert.equal(guestRetry.payload.order.ownerKey,undefined);
assert.equal((await guestCall('guest:attacker')).code,409);
assert.equal(telegramNotices,1);

seed();
documents.set(receiptPath, {orderId: 'AS-123456', totalCents: 1});
assert.equal((await call()).code, 409);
assert.equal(documents.get(receiptPath).totalCents, 1);
assert.equal(documents.has('orders/AS-123456'), false);
seed();
documents.set('coupons/sample', {code: 'SAMPLE', isActive: true, type: 'FIXED', value: 10});
assert.equal((await call('AS-123456', 1, {order: {couponCode: 'SAMPLE', total: 1, userId: 'fake'}})).code, 200);
assert.equal(documents.get(receiptPath).productsCents, 4949);
assert.equal(documents.get(receiptPath).discountCents, 1000);
assert.equal(documents.get(receiptPath).userId, 'customer');
// An issuer may gift a voucher, but campaign eligibility and one-time use stay intact.
const voucher = {code:'SHARED',isActive:true,type:'FIXED',value:10,userId:'issuer',maxUsages:1,usageCount:0};
assert.equal(couponHolderAllowed(voucher,'customer',true),true);
assert.equal(couponHolderAllowed({...voucher,loyaltyCampaign:{}},'customer',true),false);
assert.equal(couponAvailable({...voucher,maxUsages:undefined,usageCount:1}),false);
seed();
documents.set('coupons/shared',voucher);
const voucherResult=await call('AS-123456',1,{order:{couponCode:'SHARED'}});
assert.equal(voucherResult.code===200,couponSharingEnabled);
if(couponSharingEnabled){
  assert.equal(documents.get('coupons/shared').usageCount,1);
  assert.equal(documents.get('coupons/shared').isActive,false);
  assert.equal(documents.get('coupons/shared').userId,'issuer');
  assert.equal(documents.get(receiptPath).discountCents,1000);
  assert.equal((await call('AS-123456',1,{order:{couponCode:'SHARED'}})).code,200);
  assert.equal(documents.get('coupons/shared').usageCount,1);
  actingUser = 'other-buyer';
  assert.notEqual((await call('AS-654321',1,{order:{couponCode:'SHARED'}})).code,200);
  actingUser = 'customer';
}
seed();
documents.set('coupons/shared',{...voucher,userId:'customer',maxUsages:undefined});
assert.equal((await call('AS-123456',1,{order:{couponCode:'SHARED'}})).code,200);
assert.equal(documents.get('coupons/shared').isActive,false);
assert.notEqual((await call('AS-654321',1,{order:{couponCode:'SHARED'}})).code,200);
seed();
documents.set('coupons/shared',{...voucher,userId:'customer'});
conflict=()=>documents.set('coupons/shared',{...voucher,userId:'customer',usageCount:1,isActive:false});
assert.notEqual((await call('AS-123456',1,{order:{couponCode:'SHARED'}})).code,200);
assert.equal(documents.has('orders/AS-123456'),false);
seed();
documents.set('coupons/shared',{...voucher,userId:undefined});
assert.equal((await call('AS-123456',1,{order:{couponCode:'SHARED'}})).code,200);
assert.equal(documents.get('coupons/shared').usageCount,1);
actingUser='other-buyer';
assert.notEqual((await call('AS-654321',1,{order:{couponCode:'SHARED'}})).code,200);
actingUser='customer';
seed();
documents.set('coupons/shared',{...voucher,userId:undefined,minPurchase:100});
assert.notEqual((await call('AS-123456',1,{order:{couponCode:'SHARED'}})).code,200);
assert.equal(documents.get('coupons/shared').usageCount,0);
seed();
const pending={status:'Pago',stockDeducted:true,items:[{productId:6,quantity:1}],total:59.49};
const oldLot={id:'lot',publicProductId:6,quantityBought:3,quantitySold:2,units:[{id:'6115',status:'SOLD',soldToOrder:'AS-123456'},{id:'OTHER',status:'SOLD',soldToOrder:'AS-SHIPPED'},{id:'8978',status:'AVAILABLE'}]};
const released=planReleasePendingSerials('AS-123456',pending,[oldLot])!;
assert.equal(released.updatedLots[0].quantitySold,1);
assert.equal(released.updatedLots[0].units[0].status,'AVAILABLE');
assert.equal(released.updatedLots[0].units[1].soldToOrder,'AS-SHIPPED');
assert.equal(projectPublicStock(6,{},released.updatedLots,released.holds).stock,1,'Migration must preserve free stock');
assert.equal(oldLot.units[0].status,'SOLD','Pure planning does not mutate live inputs');
for(const patch of [{status:'Enviado'},{status:'Entregue'},{fulfilledAt:'yesterday'},{trackingNumber:'TRACK'},{afterSalesCount:1},{preorder:{kind:'PREORDER'}}]) assert.throws(()=>planReleasePendingSerials('AS-123456',{...pending,...patch},[oldLot]),/expedição/);
assert.throws(()=>planReleasePendingSerials('AS-123456',{...pending,items:[{productId:6,quantity:2}]},[oldLot]),/exatamente/);
documents.set('orders/AS-123456',pending);documents.set('products_inventory/lot',oldLot);
const actor={uid:'admin',email:'admin@example.test'};
await releasePendingSerials(database,ref('orders/AS-123456') as any,'AS-123456',actor);
assert.equal(documents.get('orders/AS-123456').status,'Pago');
assert.equal(documents.get('orders/AS-123456').total,59.49);
assert.equal(documents.get('products_public/6').stock,1);
const migratedCount=documents.size;
await releasePendingSerials(database,ref('orders/AS-123456') as any,'AS-123456',actor);
assert.equal(documents.size,migratedCount,'Migration is idempotent');

seed();documents.set('orders/AS-123456',pending);documents.set('products_inventory/lot',oldLot);
conflict=()=>documents.set('orders/AS-123456',{...pending,status:'Enviado'});
await assert.rejects(releasePendingSerials(database,ref('orders/AS-123456') as any,'AS-123456',actor),/expedição/);
assert.equal(documents.get('products_inventory/lot').units[0].status,'SOLD','Race with shipping must roll back migration');
seed();
documents.set('products_public/6', {name:'Filamento ELEGOO PLA Silk',price:15.49,stock:3,variants:[{name:'Dourado Silk',displayName:'Gold',price:15.49,stock:3}]});
documents.get('products_inventory/lot').variant='Dourado Silk';
const labelled=await call('AS-999999',1,{items:[{productId:6,quantity:1,selectedVariant:'Dourado Silk',selectedVariantLabel:'Spoofed'}]});
assert.equal(labelled.code,200);
assert.equal(documents.get('orders/AS-999999').items[0].selectedVariant,'Dourado Silk','Reservation identity stays stable');
assert.equal(documents.get('orders/AS-999999').items[0].selectedVariantLabel,'Gold','Display label comes from server catalog');
assert.equal(documents.get('products_inventory/lot').quantitySold,0);
assert.equal(documents.get('products_inventory/lot').reserved,1);
assert.equal((await call('AS-999999',1)).code,200,'Same order remains idempotent');
console.log('Quantity-only orders: checkout, idempotency, oversell protection, canonical display labels, manual serial selection, cancellation, timer isolation and guarded migration passed.');
