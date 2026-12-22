import assert from 'node:assert/strict';
import {buildAnnualRecap,recapPhoto,recapPhotoCandidates} from '../src/features/admin/recap-preview/recapModel';
import {makeRecapLoop,RECAP_LOOP_SECONDS} from '../src/features/admin/recap-preview/recapAudio';
import type {AdminSnapshot} from '../src/features/admin/adminTypes';
const makeOrder=(id:string,fields:Record<string,unknown>={})=>({id,date:'2026-03-08T10:00:00Z',status:'Entregue',total:100,items:[{productId:1,name:'Filamento PLA',quantity:2}],shippingInfo:{email:'test@example.invalid'},...fields});
const data={
  orders:[
    makeOrder('A',{fulfilledBy:'Admin1',createdManually:true,manualOrderCreatedBy:'uid-b'}),
    makeOrder('B',{date:'2026-09-10',fulfilledBy:'mcpoleca@gmail.com',shippingInfo:{email:'other@example.invalid'}}),
    makeOrder('C',{fulfilledBy:'Admin1',createdManually:true,manualOrderCreatedBy:'uid-a',total:40,items:[{productId:2,name:'Cabo',quantity:1}]}),
    makeOrder('D',{fulfilledBy:'Admin1',items:['Registo antigo']}),
    makeOrder('E',{fulfilledBy:'Gestor desconhecido'}),
    makeOrder('F',{status:'Cancelado',fulfilledBy:'Admin2'}),
    makeOrder('G',{status:'Devolvido',fulfilledBy:'Admin2'}),
    makeOrder('H',{status:'Pago',fulfilledBy:'Admin2'}),
    makeOrder('I',{date:'2027-01-02',fulfilledBy:'Admin2'}),
    makeOrder('J',{date:'2026-12-29',fulfilledBy:'Admin2'}),
    makeOrder('K',{date:'bad',fulfilledBy:'Admin2'}),
    makeOrder('L',{preorder:{kind:'PREORDER',status:'DEPOSIT_RECEIVED'}}),
    makeOrder('#B',{fulfilledBy:'Admin2'}),
  ],
  users:[{id:'uid-a',email:'filipe_coval_90@hotmail.com',pointsHistory:[{date:'2026-10-10',amount:20},{date:'2026-10-12',amount:-10}]},{id:'uid-b',email:'mcpoleca@gmail.com',name:'Colega'}],
  audit:[
    {id:'createA',action:'create_manual_order',targetType:'Encomenda',targetId:'A',adminEmail:'mcpoleca@gmail.com',adminId:'uid-b',createdAt:'2026-03-08T10:00:00Z'},
    {id:'client',action:'create_manual_order',targetType:'Encomenda',targetId:'E',adminEmail:'mcpoleca@gmail.com',actorType:'CLIENT',createdAt:'2026-03-08T10:00:00Z'},
  ],
  products:[{id:1,name:'Filamento PLA',category:'Impressão 3D',specs:{Material:'PLA'},description:'',price:12,stock:1,image:''},{id:2,name:'Cabo',category:'Acessórios',description:'',price:5,stock:1,image:''}],
  afterSales:[{id:'caseB',orderId:'B',money:[{id:'r',kind:'CUSTOMER_REFUND',amount:25,status:'CONFIRMED',date:'2026-09-16'},{id:'pending',kind:'CUSTOMER_REFUND',amount:50,status:'PENDING',date:'2026-09-17'}]}],
  storeReviews:[{id:'1',date:'2026-01-05',overall:5},{id:'2',date:'2026-10-05',overall:4},{id:'3',date:'2025-01-05',overall:1}],
} as unknown as AdminSnapshot;
const now=new Date('2026-12-21T18:00:00Z');
const r=buildAnnualRecap(data,2026,now);
assert.equal(r.store.orders,5);assert.equal(r.assigned,4);assert.equal(r.unassigned,1);assert.equal(r.undatedDelivered,1);
assert.equal(r.admins.filipe.orders,2);assert.equal(r.admins.colega.orders,2);
assert.equal(r.admins.filipe.prepared,3);assert.equal(r.admins.colega.manual,1);
assert.equal(r.admins.colega.valueCents,17500);assert.equal(r.admins.filipe.valueCents,14000);
assert.equal(r.store.valueCents,41500);assert.equal(r.store.units,7);assert.equal(r.store.products.length,2);assert.equal(r.store.returningCustomers,1);
assert.equal(r.store.missingItems,1);assert.equal(r.store.customers,2);assert.equal(r.store.bestMonth,2);
assert.equal(r.rating,4.5);assert.equal(r.points,20);assert.equal(r.labels.colega,'Colega');
assert.equal(buildAnnualRecap(data,2026,new Date('2027-01-01T10:00:00Z')).asOf.toISOString(),'2026-12-31T23:59:59.999Z');
const conflict={...data,audit:[...data.audit,{id:'contradiction',action:'create_manual_order',targetType:'Encomenda',targetId:'A',adminEmail:'filipecoval90@gmail.com',createdAt:'2026-03-08T10:00:00Z'}]};
assert.equal(buildAnnualRecap(conflict,2026,now).unassigned,2);
const empty=buildAnnualRecap({...data,orders:[],users:[],storeReviews:[],afterSales:[]},2026,now);
assert.equal(empty.store.returningCustomers,0);assert.equal(empty.store.products.length,0);assert.equal(empty.store.bestMonth,null);assert.equal(empty.rating,null);assert.equal(empty.assigned,0);
const customerData={...data,
  users:[{id:'uid-a',email:'filipe_coval_90@hotmail.com',tier:'Prata',totalSpent:257,loyaltyPoints:47},
    {id:'uid-b',email:'mcpoleca@gmail.com',name:'Rodrigo',tier:'Ouro',totalSpent:1234.56,loyaltyPoints:1990,pointsHistory:[{date:'2026-03-01',amount:150},{date:'2026-04-01',amount:-25},{date:'2025-04-01',amount:200}]}],
  orders:[
    makeOrder('customer-uid',{userId:'uid-b',fulfilledBy:'Admin1',total:100}),
    makeOrder('customer-email',{shippingInfo:{email:' MCPoleca@gmail.com '},fulfilledBy:'Admin1',total:50}),
    makeOrder('admin-only',{fulfilledBy:'Admin2',total:90}),
    makeOrder('contradictory',{userId:'uid-b',shippingInfo:{email:'filipe_coval_90@hotmail.com'},total:80}),
    makeOrder('last-year',{date:'2025-04-01',userId:'uid-b',total:120}),
    makeOrder('canceled',{userId:'uid-b',status:'Cancelado'}),
  ]} as unknown as AdminSnapshot;
const accountResult=buildAnnualRecap(customerData,2026,now);
assert.equal(accountResult.labels.colega,'Rodrigo');
assert.equal(accountResult.accounts.colega.metrics.orders,2);
assert.equal(accountResult.accounts.colega.metrics.valueCents,15000);
assert.equal(accountResult.accounts.colega.lifetimeSpentCents,123456);
assert.equal(accountResult.accounts.colega.balance,1990);
assert.deepEqual(accountResult.accounts.colega.tiers,['Ouro']);
assert.equal(accountResult.accounts.colega.credited,150);
assert.equal(accountResult.accounts.colega.debited,25);
assert.equal(accountResult.accounts.filipe.metrics.orders,0);
assert.equal(accountResult.admins.colega.orders,1);
assert.equal(accountResult.accounts.colega.metrics.returningCustomers,1);
assert.equal(accountResult.accounts.colega.metrics.products.length,1);
// A customer's recap follows confirmed orders placed; the store and admin
// summaries still count deliveries. Exclude drafts, returns and preorders.
const placedData={...customerData,orders:[
  ...customerData.orders,
  makeOrder('paid',{date:'2026-05-01',userId:'uid-b',status:'Pago',fulfilledBy:'Admin2'}),
  makeOrder('shipping',{date:'2026-05-08',userId:'uid-b',status:'Enviado'}),
  makeOrder('pending',{date:'2026-05-12',userId:'uid-b',status:'Pendente'}),
  makeOrder('processing',{date:'2026-05-18',userId:'uid-b',status:'Processamento'}),
  makeOrder('pickup',{date:'2026-06-03',userId:'uid-b',status:'Levantamento em Loja'}),
  makeOrder('complaint',{date:'2026-06-04',userId:'uid-b',status:'Reclamação'}),
  makeOrder('draft',{date:'2026-05-13',userId:'uid-b',status:'A confirmar'}),
  makeOrder('unconfirmed',{date:'2026-05-14',userId:'uid-b',status:'Pendente',awaitingCustomerConfirmation:true}),
  makeOrder('returned',{date:'2026-05-15',userId:'uid-b',status:'Devolvido'}),
  makeOrder('preorder',{date:'2026-05-16',userId:'uid-b',status:'Pago',preorder:{kind:'PREORDER',status:'DEPOSIT_RECEIVED'}}),
  makeOrder('future',{date:'2026-12-30',userId:'uid-b',status:'Pago'}),
  makeOrder('#paid',{date:'2026-05-01',userId:'uid-b',status:'Pago'}),
]} as unknown as AdminSnapshot;
const placedResult=buildAnnualRecap(placedData,2026,now);
assert.equal(placedResult.accounts.colega.metrics.orders,8);
assert.equal(placedResult.accounts.colega.metrics.months[4],4);
assert.equal(placedResult.accounts.colega.metrics.bestMonth,4);
assert.equal(placedResult.accounts.colega.metrics.valueCents,75000);
assert.equal(placedResult.accounts.colega.lifetimeSpentCents,123456);
assert.equal(placedResult.store.orders,accountResult.store.orders);
assert.equal(placedResult.admins.colega.orders,accountResult.admins.colega.orders);
const unknownCustomer=buildAnnualRecap({...data,orders:[makeOrder('unknown-1',{shippingInfo:{}}),makeOrder('unknown-2',{shippingInfo:{}})]} as unknown as AdminSnapshot,2026,now);
assert.equal(unknownCustomer.store.orders,2);assert.equal(unknownCustomer.store.customers,0);assert.equal(unknownCustomer.store.returningCustomers,0);
assert.equal(empty.accounts.colega.lifetimeSpentCents,null);
const photoData={...data,orders:[
 makeOrder('photoA',{items:[{productId:1,name:'Filamento PLA',quantity:1,image:'https://via.placeholder.com/300'}]}),
 makeOrder('photoB',{items:[{productId:1,name:'Filamento PLA',quantity:2,selectedVariant:'Preto',image:'javascript:alert(1)'}]}),
 makeOrder('photoC',{items:[{productId:2,name:'Cabo',quantity:2,image:'https://example.invalid/order-image.jpg'}]}),
 makeOrder('photoD',{items:[{productId:3,name:'Produto sem foto',quantity:1}]}),
 ],products:[{...data.products[0],image:'',variants:[{name:'Preto',price:12,image:'https://example.invalid/variant.jpg'}]},{...data.products[1],image:'https://example.invalid/catalog.jpg'}]};
const photos=buildAnnualRecap(photoData as unknown as AdminSnapshot,2026,now).store.products;
assert.equal(photos.find(p=>p.name==='Filamento PLA')?.image,'https://example.invalid/variant.jpg');
assert.equal(photos.find(p=>p.name==='Cabo')?.image,'https://example.invalid/catalog.jpg');
assert.deepEqual(photos.find(p=>p.name==='Cabo')?.photos,['https://example.invalid/catalog.jpg','https://example.invalid/order-image.jpg']);
assert.equal(photos.find(p=>p.name==='Produto sem foto')?.image,undefined);
assert.equal(recapPhoto('https://via.placeholder.com/300','/products/real.png'),'/products/real.png');
assert.equal(recapPhoto('javascript:alert(1)','//example.invalid/image.jpg'),undefined);
const loop=makeRecapLoop(22050);
assert.equal(loop.length,Math.round(RECAP_LOOP_SECONDS*22050));assert.equal(loop[0],0);assert.equal(loop.at(-1),0);
assert.ok(loop.some(v=>Math.abs(v)>.05));assert.ok(loop.every(v=>Number.isFinite(v)&&Math.abs(v)<.351));
assert.deepEqual(recapPhotoCandidates('javascript:alert(1)','/product/real.png','/product/real.png','https://example.invalid/catalog.jpg'),['/product/real.png','https://example.invalid/catalog.jpg']);
console.log('Annual recap: customer order placement, delivery/date filters, legacy admin aliases, exclusive attribution, preparation versus creation, conflicts, duplicates, unknowns, returns, monthly totals and real-data-only empty state: OK');
