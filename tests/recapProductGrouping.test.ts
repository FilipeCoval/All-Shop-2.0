import assert from 'node:assert/strict';
import type {AdminSnapshot} from '../src/features/admin/adminTypes';
import {buildGroupedAnnualRecap,canonicalRecapProductName,RECAP_TOP_PRODUCTS,RECAP_FINALE_TITLE} from '../src/features/admin/recap-preview/recapPresentation';
import {buildRecapVideo,videoDuration} from '../src/features/admin/recap-preview/recapVideoModel';

// All fixtures are synthetic and contain no identity or contact information.
const catalog=[
  {id:101,name:'TV Box H96 Max M2',category:'TV & Streaming',image:'/catalog/fixture-box.webp'},
  {id:102,name:'TV Box H96 Max M2 - Android 14',category:'TV & Streaming'},
  {id:103,name:'Xiaomi TV Box S (3ª Geração)',category:'TV & Streaming'},
  {id:104,name:'Filamento PLA',category:'Impressão 3D'},
  {id:105,name:'Filamento PLA+',category:'Impressão 3D'},
  {id:106,name:'TV Box H96 Max M2 Pro',category:'TV & Streaming'},
  {id:107,name:'Cabo USB',category:'Acessórios'},
];
const items=[
  {productId:101,name:'TV Box H96 Max M2',quantity:36},
  {productId:102,name:'TV Box H96 Max M2 - Android 14',quantity:21},
  {productId:103,name:'Xiaomi TV Box S (3ª Geração) - nome antigo',quantity:34},
  {productId:104,name:'Filamento PLA - Branco',quantity:12,selectedVariant:'Branco'},
  {productId:104,name:'Filamento PLA - Preto',quantity:3,selectedVariant:'Preto'},
  {productId:105,name:'Filamento PLA+',quantity:11},
  {productId:106,name:'TV Box H96 Max M2 Pro',quantity:4},
  {productId:107,name:'Cabo USB',quantity:2},
  {name:'H96 Max M2 – Android 13',quantity:1},
];
const order={id:'fixture-order',date:'2026-03-08T10:00:00Z',status:'Entregue',total:100,fulfilledBy:'Admin1',items};
const input={orders:[order],products:catalog,users:[],audit:[],afterSales:[],storeReviews:[]} as unknown as AdminSnapshot;
const before=JSON.stringify(input);
const result=buildGroupedAnnualRecap(input,2026,new Date('2026-12-23T12:00:00Z'));
assert.equal(JSON.stringify(input),before,'must not modify the source orders or stock');
assert.equal(result.store.products.length,6);
assert.equal(result.store.products[0].name,'TV Box H96 Max M2');
assert.equal(result.store.products[0].quantity,58);
assert.equal(result.store.products[1].quantity,34);
assert.equal(result.store.products[2].name,'Filamento PLA');
assert.equal(result.store.products[2].quantity,15);
assert.ok(result.store.products.some(p=>p.name==='Filamento PLA+'&&p.quantity===11));
assert.ok(result.store.products.some(p=>p.name==='TV Box H96 Max M2 Pro'&&p.quantity===4));
assert.equal(result.store.units,items.reduce((sum,p)=>sum+p.quantity,0));
assert.equal(result.admins.filipe.products[0].quantity,58);
assert.equal(canonicalRecapProductName('Comando para H96 Max M2'),'Comando para H96 Max M2');
assert.equal(canonicalRecapProductName('TV Box H96 Max M2 - Android 14'),'TV Box H96 Max M2');
assert.equal(canonicalRecapProductName('H96 Max M2 Pro'),'H96 Max M2 Pro');
const video=buildRecapVideo(result,'loja','client');
const favorites=video.slides.find(s=>s.kind==='favorites');
assert.equal(favorites?.kind==='favorites'&&favorites.products.length,RECAP_TOP_PRODUCTS);
assert.equal(favorites?.kind==='favorites'&&favorites.products[0].quantity,58);
assert.equal(favorites?.seconds,15);
assert.equal(videoDuration(video),40);
assert.equal(video.slides.at(-1)?.title,RECAP_FINALE_TITLE);
assert.equal(RECAP_FINALE_TITLE,'Obrigada por este ano maravilhoso!');
console.log('Recap product grouping: catalog rename, historic H96 aliases, variants, distinct products, top five and final message OK.');
