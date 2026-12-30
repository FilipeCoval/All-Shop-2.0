import { couponUsageLimit } from '../domain/couponPolicy.js';
import { loyaltyWritesEnabled } from './loyaltyActivation.js';
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue, type Firestore, type Transaction, type DocumentData } from 'firebase-admin/firestore';
import { LOYALTY_PROFILE_COLLECTION, loyaltyYear } from '../domain/loyaltyProfile.js';
import { LOYALTY_2027_START, INVITE_POINTS, type OrderAssessment } from '../domain/liveLoyalty.js';
import { earnedTier, greaterTier, legacyLevel, qualifiesReferral, rank, saleRewards, safeCents, walletDiscount, type WalletProfile } from '../domain/loyaltyRewards.js';
import { achievementLevel } from '../domain/annualAchievements.js';
import { campaignUsageRef } from './loyaltyCampaigns.js';
const profileRef=(db:Firestore,uid:string)=>db.collection(LOYALTY_PROFILE_COLLECTION).doc(uid);
const receiptRef=(db:Firestore,id:string)=>db.collection('loyalty_checkout_receipts_v1').doc(id);
const settlementRef=(db:Firestore,id:string)=>db.collection('loyalty_sale_rewards_v1').doc(id);
const codeRef=(db:Firestore,code:string)=>db.collection('loyalty_referral_codes_v1').doc(code);
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
const isUid=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=180&&!value.includes('/');
export const validCode=(value:unknown)=>/^AS[A-Z0-9]{10}$/.test(String(value||'').trim().toUpperCase());
const movement=(db:Firestore,tx:Transaction,uid:string,id:string,kind:string,cents:number,now:number)=>{if(cents!==0)tx.set(db.collection('loyalty_coin_movements_v1').doc(hash(uid+'\0'+id+'\0'+kind)),{uid,orderId:id,kind,cents,date:new Date(now).toISOString()});};
const add=(p:WalletProfile,key:keyof WalletProfile,delta:number)=>safeCents(p[key])+delta;
type CheckoutEligibility={buyerMestre:boolean;referrerUid:string|null;referrerMestre:boolean;alreadyQualified:boolean};
type CheckoutReceipt={loyaltyVersion?:number;userId?:string;eligibility?:CheckoutEligibility;coinsUsedCents?:number;couponUse?:{id:string;campaign:boolean;points:number};released?:boolean;afterSalesReleased?:boolean;checkoutAdjustmentRevision?:number};
export function hasLoyaltyEligibility(receipt:CheckoutReceipt|undefined,uid:string|null|undefined):boolean{
  const e=receipt?.eligibility;
  return !!uid&&receipt?.loyaltyVersion===2&&receipt.userId===uid&&receipt.released!==true&&!!e
    &&typeof e.buyerMestre==='boolean'&&typeof e.referrerMestre==='boolean'&&typeof e.alreadyQualified==='boolean'
    &&(e.referrerUid===null||isUid(e.referrerUid)&&e.referrerUid!==uid);
}
export async function prepareLoyaltyCheckout(db:Firestore,tx:Transaction,uid:string|null|undefined,requestCoins:unknown,referralCode:unknown,subtotalCents:number,hasCoupon:boolean,now:number,orderId:string){
  const disabled={coins:0,eligibility:null,apply:()=>{}};
  if(!loyaltyWritesEnabled()){if(requestCoins||referralCode)throw Error('O programa AllCoins ainda não está ativo.');return disabled;}
  if(now<LOYALTY_2027_START||!uid){if(requestCoins)throw Error('AllCoins exigem uma conta e o programa de 2027.');if(referralCode&&now>=LOYALTY_2027_START)throw Error('Inicia sessão para usar um código de recomendação.');return disabled;}
  const ref=profileRef(db,uid);
  const [profileDoc,userDoc]=await Promise.all([tx.get(ref),tx.get(db.collection('users').doc(uid))]);
  const p=(profileDoc.data()||{}) as WalletProfile;
  const u=userDoc.data();
  if(!u||u.isGuest||u.isMerged){if(requestCoins||referralCode)throw Error('Conta de cliente indisponível.');return disabled;}
  const coins=walletDiscount(requestCoins,p.balanceCents,subtotalCents,hasCoupon);
  let referrerUid=isUid(p.referrerUid)?p.referrerUid:null;
  let newLink=false;
  const code=String(referralCode||'').trim().toUpperCase();
  if(code&&!referrerUid){
    if(!validCode(code))throw Error('Código de recomendação inválido.');
    // Never recruit an existing buyer; abandoned drafts and cancelled orders do not count.
    const [codeDoc,orders]=await Promise.all([tx.get(codeRef(db,code)),tx.get(db.collection('orders').where('userId','==',uid))]);
    const old=orders.docs.some(d=>d.id!==orderId&&!['A confirmar','Cancelado','Devolvido'].includes(String(d.data()?.status)));
    if(old||Number(u.totalSpent||0)>0)throw Error('O convite destina-se a novos clientes antes da primeira compra.');
    const candidate=codeDoc.data()?.uid;
    if(!isUid(candidate)||candidate===uid)throw Error('Código de recomendação inválido.');
    referrerUid=candidate;newLink=true;
  }
  let ambassador:WalletProfile={};
  if(referrerUid){
    const [a,account]=await Promise.all([tx.get(profileRef(db,referrerUid)),tx.get(db.collection('users').doc(referrerUid))]);
    if(account.exists&&!account.data()?.isGuest&&!account.data()?.isMerged)ambassador=a.data()||{};
    if(newLink&&(!ambassador.ambassadorActive||ambassador.activeTier!=='Mestre'||!ambassador.activeTierConfirmed))throw Error('Este embaixador não está ativo.');
  }
  const eligible:CheckoutEligibility={buyerMestre:p.activeTierConfirmed===true&&p.activeTier==='Mestre',referrerUid,referrerMestre:ambassador.activeTierConfirmed===true&&ambassador.activeTier==='Mestre'&&ambassador.ambassadorActive===true,alreadyQualified:!!p.qualifiedOrderId};
  return {coins,eligibility:eligible,apply:()=>{
    if(newLink&&referrerUid){tx.set(ref,{referrerUid},{merge:true});tx.set(profileRef(db,referrerUid),{pendingReferrals:add(ambassador,'pendingReferrals',1)},{merge:true});}
    if(coins>0){tx.set(ref,{balanceCents:add(p,'balanceCents',-coins)},{merge:true});movement(db,tx,uid,orderId,'utilizacao',-coins,now);}
  }};
}

// Registered preorders and explicitly linked new manual orders capture the same
// eligibility at creation, not when delivered or subsequently reconciled.
export async function prepareRegisteredSaleProof(db:Firestore,tx:Transaction,uid:string|null|undefined,orderId:string,now:number,source:'preorder'|'manual'){
  const plan=await prepareLoyaltyCheckout(db,tx,uid,0,undefined,0,false,now,orderId);
  if(!uid||!plan.eligibility)return ()=>{};
  const ref=receiptRef(db,orderId);
  const existing=await tx.get(ref);
  if(existing.exists)throw Error('Já existe um registo de elegibilidade para esta referência.');
  return ()=>tx.create(ref,{version:1,loyaltyVersion:2,source,userId:uid,orderId,eligibility:plan.eligibility,coinsUsedCents:0,recordedAt:FieldValue.serverTimestamp()});
}

type Award={userId:string;personal:number;referrerUid:string|null;referral:number;paid:number;contribution:number;qualification:boolean;revision:number;active:boolean;at:string};
export async function prepareSaleSettlement(db:Firestore,tx:Transaction,row:OrderAssessment,receipt:CheckoutReceipt|undefined,legacy:unknown,now:number){
  if(!loyaltyWritesEnabled())throw Error('A atribuição de novas recompensas está desativada.');
  if(!row.userId||row.state!=='eligible'||!hasLoyaltyEligibility(receipt,row.userId))return {apply:()=>{},changed:false};
  const uid=row.userId, id=row.id, ref=profileRef(db,uid);
  const [priorDoc,profileDoc,userDoc]=await Promise.all([tx.get(settlementRef(db,id)),tx.get(ref),tx.get(db.collection('users').doc(uid))]);
  const prior=priorDoc.data() as Award|undefined;
  if(prior?.active)throw Error('Retira primeiro a conferência anterior para reverter as recompensas antes de confirmar os novos valores.');
  if(!userDoc.exists||userDoc.data()?.isGuest||userDoc.data()?.isMerged)throw Error('Conta inválida para recompensas.');
  const p=(profileDoc.data()||{}) as WalletProfile;
  const e=receipt!.eligibility;
  const target=e?.referrerUid&&e.referrerUid===p.referrerUid&&e.referrerUid!==uid&&isUid(e.referrerUid)?e.referrerUid:null;
  const [aDoc,aUser]=target?await Promise.all([tx.get(profileRef(db,target)),tx.get(db.collection('users').doc(target))]):[null,null];
  const a=(aDoc?.data()||{}) as WalletProfile;
  const paid=safeCents(row.paidCents),contribution=safeCents(row.contributionCents);
  const qualification=!!target&&e?.referrerMestre===true&&!p.qualifiedOrderId&&qualifiesReferral(paid,contribution)&&!!aUser?.exists&&!aUser.data()?.isMerged&&!aUser.data()?.isGuest;
  const commissionEligible=!!target&&e?.referrerMestre===true&&(!!p.qualifiedOrderId||qualification)&&!!aUser?.exists&&!aUser.data()?.isMerged&&!aUser.data()?.isGuest;
  const coins=saleRewards(paid,contribution,e?.buyerMestre===true,commissionEligible);
  const revision=(prior?.revision||0)+1;
  const next:WalletProfile={...p,legacyTier:greaterTier(legacyLevel(p.legacyTier),legacyLevel(legacy)),balanceCents:add(p,'balanceCents',coins.personal),contributionCents:add(p,'contributionCents',contribution),confirmedPaidCents:add(p,'confirmedPaidCents',paid),confirmedOrders:add(p,'confirmedOrders',1),...(qualification?{qualifiedOrderId:id}:{})};
  const level=earnedTier(next,now);
  const year=String(loyaltyYear(now));
  const award:Award={userId:uid,personal:coins.personal,referrerUid:commissionEligible||qualification?target:null,referral:coins.referral,paid,contribution,qualification,revision,active:true,at:new Date(now).toISOString()};
  return {changed:true,level,previousLevel:p.activeTier||legacyLevel(legacy),personal:coins.personal,referral:coins.referral,referrerUid:target,qualification,apply:()=>{
    tx.set(ref,{...next,activeTier:level,activeTierConfirmed:true,yearTiers:{...p.yearTiers,[year]:level}},{merge:true});
    tx.set(db.collection('users').doc(uid),{tier:level,...(qualification?{loyaltyPoints:FieldValue.increment(INVITE_POINTS),pointsHistory:FieldValue.arrayUnion({id:'invite-'+id+'-'+revision,date:award.at,amount:INVITE_POINTS,reason:'Primeira compra elegível por convite'})}:{})},{merge:true});
    movement(db,tx,uid,id,'compra-'+revision,coins.personal,now);
    if(target&&(commissionEligible||qualification)){tx.set(profileRef(db,target),{balanceCents:add(a,'balanceCents',coins.referral),referredPaidCents:add(a,'referredPaidCents',paid),referredCoinsCents:add(a,'referredCoinsCents',coins.referral),...(qualification?{referredCustomers:add(a,'referredCustomers',1),pendingReferrals:Math.max(0,add(a,'pendingReferrals',-1))}:{})},{merge:true});movement(db,tx,target,id,'recomendacao-'+revision,coins.referral,now);}
    tx.set(settlementRef(db,id),award);
  }};
}

// Read everything before the caller writes the order/stock. One receipt releases
// redeemed credits and coupon usage at most once; earned rewards have a signed reversal.
export async function prepareLoyaltyReversal(db:Firestore,tx:Transaction,id:string,now:number,releaseCheckout:boolean|'afterSales'|'undoAfterSales'=false,expectedUid?:string|null){
  const [r,s]=await Promise.all([tx.get(receiptRef(db,id)),tx.get(settlementRef(db,id))]);
  const receipt=r.data() as CheckoutReceipt|undefined, award=s.data() as Award|undefined;
  const postSale=releaseCheckout==='afterSales'||releaseCheckout==='undoAfterSales';
  const trustedPostSale=postSale&&isUid(expectedUid)&&receipt?.userId===expectedUid&&(!award?.active||award.userId===expectedUid);
  const restore=(releaseCheckout===true||releaseCheckout==='afterSales'&&trustedPostSale)&&receipt?.loyaltyVersion===2&&!receipt.released;
  const undo=releaseCheckout==='undoAfterSales'&&trustedPostSale&&receipt?.loyaltyVersion===2&&receipt.released===true&&receipt.afterSalesReleased===true;
  const adjustment=restore?1:undo?-1:0;
  if(!award?.active&&!adjustment)return ()=>{};
  const uid=award?.active?award.userId:receipt?.userId;
  if(!isUid(uid))return ()=>{};
  const [profile,user,ambassador,coupon,usage]=await Promise.all([
    tx.get(profileRef(db,uid)),tx.get(db.collection('users').doc(uid)),
    award?.active&&isUid(award.referrerUid)?tx.get(profileRef(db,award.referrerUid)):Promise.resolve(null),
    adjustment&&receipt?.couponUse?tx.get(db.collection('coupons').doc(receipt.couponUse.id)):Promise.resolve(null),
    adjustment&&receipt?.couponUse?.campaign?tx.get(campaignUsageRef(db,receipt.couponUse.id,uid)):Promise.resolve(null),
  ]);
  const p=(profile.data()||{}) as WalletProfile,a=(ambassador?.data()||{}) as WalletProfile;
  // The qualifying purchase can be replaced by another confirmed eligible sale.
  // Keep the one-time bonus and association when the customer still qualifies.
  const wasQualification=!!award?.active&&award.qualification&&p.qualifiedOrderId===id;
  const alternative=wasQualification?(await tx.get(db.collection('loyalty_sale_rewards_v1').where('userId','==',uid))).docs
    .filter(d=>{const x=d.data() as Award;return d.id!==id&&x.active&&x.referrerUid===award!.referrerUid&&qualifiesReferral(x.paid,x.contribution);})
    .sort((a,b)=>String(a.data().at).localeCompare(String(b.data().at))||a.id.localeCompare(b.id))[0]:undefined;
  const revokeQualification=wasQualification&&!alternative;
  const used=adjustment*safeCents(receipt?.coinsUsedCents),points=adjustment*safeCents(receipt?.couponUse?.points);
  const adjustmentRevision=safeCents(receipt?.checkoutAdjustmentRevision)+1;
  return ()=>{
    const patch:WalletProfile={balanceCents:add(p,'balanceCents',used)-(award?.active?award.personal:0)};
    if(award?.active){
      patch.contributionCents=add(p,'contributionCents',-award.contribution);patch.confirmedPaidCents=add(p,'confirmedPaidCents',-award.paid);patch.confirmedOrders=Math.max(0,add(p,'confirmedOrders',-1));
      if(wasQualification){patch.qualifiedOrderId=alternative?.id??null;if(alternative)tx.set(alternative.ref,{qualification:true},{merge:true});}
      patch.activeTier=earnedTier({...p,...patch},now);patch.activeTierConfirmed=true;patch.yearTiers={...p.yearTiers,[String(loyaltyYear(now))]:patch.activeTier};
      tx.set(settlementRef(db,id),{active:false,reversedAt:new Date(now).toISOString()},{merge:true});
      movement(db,tx,uid,id,'reversao-compra-'+award.revision,-award.personal,now);
      if(award.referrerUid){tx.set(profileRef(db,award.referrerUid),{balanceCents:add(a,'balanceCents',-award.referral),referredCoinsCents:add(a,'referredCoinsCents',-award.referral),referredPaidCents:add(a,'referredPaidCents',-award.paid),...(revokeQualification?{referredCustomers:Math.max(0,add(a,'referredCustomers',-1)),pendingReferrals:add(a,'pendingReferrals',1)}:{})},{merge:true});movement(db,tx,award.referrerUid,id,'reversao-recomendacao-'+award.revision,-award.referral,now);}
    }
    tx.set(profileRef(db,uid),patch,{merge:true});
    const pointDelta=points-(revokeQualification?INVITE_POINTS:0);
    if(user.exists&&(pointDelta||patch.activeTier))tx.set(db.collection('users').doc(uid),{...(patch.activeTier?{tier:patch.activeTier}:{}),...(pointDelta?{loyaltyPoints:FieldValue.increment(pointDelta),pointsHistory:FieldValue.arrayUnion({id:'reversal-'+id+'-'+(award?.revision||0)+(adjustment?'-checkout-'+adjustmentRevision:''),date:new Date(now).toISOString(),amount:pointDelta,reason:undo?'Correção de reembolso':restore&&postSale?'Reposição por devolução':'Reposição de recompensas / cancelamento'})}:{})},{merge:true});
    if(adjustment){
      tx.set(receiptRef(db,id),{released:!!restore,afterSalesReleased:!!restore&&postSale,checkoutAdjustmentRevision:adjustmentRevision},{merge:true});
      movement(db,tx,uid,id,postSale?(restore?'reposicao-pos-venda-':'utilizacao-pos-venda-')+adjustmentRevision:'reposicao',used,now);
      if(coupon?.exists){
        const data=coupon.data()!,count=Math.max(0,safeCents(data.usageCount)-adjustment);
        const limit=couponUsageLimit(data);
        const reopen=restore&&data.loyaltyAutoExhausted&&(limit===undefined||count<limit);
        const exhaust=undo&&data.isActive===true&&limit!==undefined&&count>=limit;
        tx.set(coupon.ref,{usageCount:count,...(reopen?{isActive:true,loyaltyAutoExhausted:false}:exhaust?{isActive:false,loyaltyAutoExhausted:true}:{})},{merge:true});
      }
      if(usage?.exists)tx.set(usage.ref,{count:Math.max(0,safeCents(usage.data()?.count)-adjustment)},{merge:true});
    }
  };
}

export async function setAmbassador(db:Firestore,uid:string,active:boolean,now=Date.now()){
  if(!loyaltyWritesEnabled())throw Error('O programa ainda não está ativo.');
  if(now<LOYALTY_2027_START)throw Error('O programa começa em 1 de janeiro de 2027.');
  const code='AS'+randomBytes(5).toString('hex').toUpperCase();
  return db.runTransaction(async tx=>{
    const ref=profileRef(db,uid);const [doc,user]=await Promise.all([tx.get(ref),tx.get(db.collection('users').doc(uid))]);const p=(doc.data()||{}) as WalletProfile;
    if(!user.exists||user.data()?.isGuest||user.data()?.isMerged)throw Error('Conta inválida.');
    if(active&&(!p.activeTierConfirmed||p.activeTier!=='Mestre'))throw Error('A adesão exige o escalão Mestre.');
    const nextCode=p.ambassadorCode||code;
    if(active&&!p.ambassadorCode){const existing=await tx.get(codeRef(db,nextCode));if(existing.exists)throw Error('Tenta novamente.');tx.create(codeRef(db,nextCode),{uid});}
    tx.set(ref,{ambassadorActive:active,...(active?{ambassadorCode:nextCode}:{})},{merge:true});
  });
}
export async function loadWallet(db:Firestore,uid:string,now=Date.now()){
  const [doc,entries]=await Promise.all([profileRef(db,uid).get(),db.collection('loyalty_coin_movements_v1').where('uid','==',uid).get()]);
  const p=(doc.data()||{}) as WalletProfile;
  return {active:loyaltyWritesEnabled()&&now>=LOYALTY_2027_START,tier:p.activeTierConfirmed?achievementLevel(p.activeTier):null,balanceCents:Math.max(0,safeCents(p.balanceCents)),ambassadorActive:!!p.ambassadorActive&&p.activeTier==='Mestre',code:p.ambassadorCode||null,associated:!!p.qualifiedOrderId,pendingInvite:!!p.referrerUid&&!p.qualifiedOrderId,referredCustomers:safeCents(p.referredCustomers),pendingReferrals:safeCents(p.pendingReferrals),referredPaidCents:safeCents(p.referredPaidCents),referredCoinsCents:safeCents(p.referredCoinsCents),movements:entries.docs.map(d=>{const x=d.data();return {id:d.id,kind:x.kind,cents:x.cents,date:x.date,orderId:x.kind?.includes('recomendacao')?null:x.orderId};}).sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,100)};
}
