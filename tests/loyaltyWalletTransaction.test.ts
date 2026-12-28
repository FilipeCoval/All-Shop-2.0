import assert from 'node:assert/strict';
import {prepareLoyaltyCheckout,prepareSaleSettlement,prepareLoyaltyReversal,setAmbassador,prepareRegisteredSaleProof} from '../src/server/loyaltyWallet';
import type {OrderAssessment} from '../src/domain/liveLoyalty';
const now=Date.parse('2027-02-01T10:00:00Z');
const store=new Map<string,any>();
const p='loyalty_customer_profile_v1/';
const docs=(name:string)=>({name,doc:(id='auto')=>({path:name+'/'+id,id}),where:(field:string,op:string,value:any)=>({name,field,op,value})});
const snapshot=(ref:any)=>({ref,id:ref.id,exists:store.has(ref.path),data:()=>store.get(ref.path)});
const db:any={collection:docs,runTransaction:async(fn:any)=>{
 const writes:(()=>void)[]=[];
 const update=(ref:any,data:any,merge=false)=>writes.push(()=>{
   const value=merge?{...store.get(ref.path)}:{};
   for(const [k,v] of Object.entries(data) as any){if(v?.constructor?.name==='NumericIncrementTransform')value[k]=Number(value[k]||0)+v.operand;else if(v?.constructor?.name==='ArrayUnionTransform')value[k]=[...(value[k]||[]),...v.elements];else value[k]=v;}
   store.set(ref.path,value);
 });
 const tx={get:async(r:any)=>{assert.equal(writes.length,0,'all reads before writes');if(r.path)return snapshot(r);return {docs:[...store.keys()].filter(k=>k.startsWith(r.name+'/')&&(!r.field||store.get(k)[r.field]===r.value)).map(k=>snapshot({path:k,id:k.split('/').pop()}))};},set:(r:any,v:any,o:any)=>update(r,v,o?.merge),create:(r:any,v:any)=>{assert(!store.has(r.path));update(r,v);}};
 const result=await fn(tx);writes.forEach(w=>w());return result;
}};
const put=(key:string,data:any)=>store.set(key,data);
put('users/buyer',{tier:'Ouro',totalSpent:0,loyaltyPoints:0,pointsHistory:[]});
put('users/ambassador',{tier:'Mestre'});
put(p+'ambassador',{activeTier:'Mestre',activeTierConfirmed:true,balanceCents:0});
await setAmbassador(db,'ambassador',true,now);
const code=store.get(p+'ambassador').ambassadorCode;
assert(/^AS[A-F0-9]{10}$/.test(code));
const checkout=await db.runTransaction(async(tx:any)=>{const plan=await prepareLoyaltyCheckout(db,tx,'buyer',0,code,11500,false,now,'AS-a');plan.apply();return plan;});
assert.equal(store.get(p+'buyer').referrerUid,'ambassador');
assert.equal(store.get(p+'ambassador').pendingReferrals,1);
assert.equal(checkout.eligibility.referrerMestre,true);
const receipt={loyaltyVersion:2,userId:'buyer',eligibility:checkout.eligibility,coinsUsedCents:0};
put('loyalty_checkout_receipts_v1/AS-a',receipt);
const row:OrderAssessment={id:'AS-a',userId:'buyer',state:'eligible',paidCents:11500,contributionCents:2467,commissionCents:null,confirmedAfter:null,reasons:[],shippingNeedsConfirmation:false,lotIds:[],shippingPaidCents:0,freightCents:0,productCostCents:9033};
await db.runTransaction(async(tx:any)=>{const plan=await prepareSaleSettlement(db,tx,row,receipt,'Ouro',now);plan.apply();});
assert.equal(store.get(p+'ambassador').balanceCents,25);
assert.equal(store.get(p+'ambassador').referredCustomers,1);
assert.equal(store.get(p+'ambassador').pendingReferrals,0);
assert.equal(store.get(p+'buyer').qualifiedOrderId,'AS-a');
assert.equal(store.get('users/buyer').loyaltyPoints,100);
await assert.rejects(db.runTransaction(async(tx:any)=>{const plan=await prepareSaleSettlement(db,tx,row,receipt,'Ouro',now);plan.apply();}),/conferência anterior/);
const second=await db.runTransaction(async(tx:any)=>{const plan=await prepareLoyaltyCheckout(db,tx,'buyer',0,undefined,11500,false,now,'AS-b');plan.apply();return plan;});
assert(second.eligibility.alreadyQualified);
const secondReceipt={...receipt,eligibility:second.eligibility};
await db.runTransaction(async(tx:any)=>{const plan=await prepareSaleSettlement(db,tx,{...row,id:'AS-b'},secondReceipt,'Ouro',now);plan.apply();});
assert.equal(store.get(p+'ambassador').balanceCents,50);
assert.equal(store.get('users/buyer').loyaltyPoints,100);
await db.runTransaction(async(tx:any)=>{const reverse=await prepareLoyaltyReversal(db,tx,'AS-a',now,true);reverse();});
assert.equal(store.get(p+'ambassador').balanceCents,25);
assert.equal(store.get('users/buyer').loyaltyPoints,0);
await db.runTransaction(async(tx:any)=>{const reverse=await prepareLoyaltyReversal(db,tx,'AS-a',now,true);reverse();});
assert.equal(store.get(p+'ambassador').balanceCents,25);
const before=store.get(p+'ambassador').balanceCents;
await db.runTransaction(async(tx:any)=>{const plan=await prepareLoyaltyCheckout(db,tx,'ambassador',20,undefined,1000,false,now,'AS-c');plan.apply();});
assert.equal(store.get(p+'ambassador').balanceCents,before-20);
put('loyalty_checkout_receipts_v1/AS-c',{loyaltyVersion:2,userId:'ambassador',coinsUsedCents:20});
await db.runTransaction(async(tx:any)=>{const reverse=await prepareLoyaltyReversal(db,tx,'AS-c',now,true);reverse();});
assert.equal(store.get(p+'ambassador').balanceCents,before);
console.log('Wallet transactions: invite, first purchase, automatic direct referral, one-time bonus, award reversal, idempotent wallet restoration passed.');

// New manual and registered preorder paths capture eligibility, not credits.
const proofBalance=store.get(p+'ambassador').balanceCents;
for(const [id,source] of [['AS-manual','manual'],['AS-preorder','preorder']] as const){
  await db.runTransaction(async(tx:any)=>{const apply=await prepareRegisteredSaleProof(db,tx,'ambassador',id,now,source);apply();});
  const proof=store.get('loyalty_checkout_receipts_v1/'+id);
  assert.equal(proof.userId,'ambassador');assert.equal(proof.source,source);assert.equal(proof.loyaltyVersion,2);
  assert.equal(proof.eligibility.buyerMestre,true);assert.equal(proof.coinsUsedCents,0);
  await assert.rejects(db.runTransaction(async(tx:any)=>{const apply=await prepareRegisteredSaleProof(db,tx,'ambassador',id,now,source);apply();}),/Já existe/);
}
await db.runTransaction(async(tx:any)=>{const apply=await prepareRegisteredSaleProof(db,tx,'ambassador','AS-before',Date.parse('2026-12-31T23:59:59Z'),'manual');apply();});
assert(!store.has('loyalty_checkout_receipts_v1/AS-before'));assert.equal(store.get(p+'ambassador').balanceCents,proofBalance);
console.log('Manual and preorder eligibility snapshots: no premature writes and no duplicate proof.');
