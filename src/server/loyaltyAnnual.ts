import { loyaltyMedalsWritesEnabled } from './loyaltyActivation.js';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { appendAnnualAchievement,achievementLevel } from '../domain/annualAchievements.js';
import { closedMedals, loyaltyYear, LOYALTY_PROFILE_COLLECTION } from '../domain/loyaltyProfile.js';
import { LOYALTY_2027_START } from '../domain/liveLoyalty.js';
import { legacyLevel, greaterTier } from '../domain/loyaltyRewards.js';

// Never downgrade or guess a historical achievement when evidence is incomplete.
export function legacy2026Medal(spend:number,legacy:unknown,complete:boolean){
  if(!complete||!Number.isFinite(spend)||spend<=0)return null;
  const evidenced=spend>=600?'Ouro':spend>=250?'Prata':'Bronze';
  const old=legacyLevel(legacy);
  const supported=old==='Ouro'&&spend>=500?'Ouro':old==='Prata'&&spend>=200?'Prata':'Bronze';
  const level=greaterTier(evidenced,supported);
  return greaterTier(level,old)===level?level:null;
}

// Historical orders are corroborated by server receipts or physically sold units.
// Do not use the current 2027 status of the account to invent older achievements.
export async function closeAnnualForCustomer(db:Firestore,uid:string,now=Date.now()){
  const year=loyaltyYear(now);
  if(!loyaltyMedalsWritesEnabled()||year<=2026)return;
  const ref=db.collection(LOYALTY_PROFILE_COLLECTION).doc(uid);
  const initial=await ref.get();
  const saved=initial.data()||{};
  if(closedMedals(saved.medals,now).some(m=>m.year===2026)&&!Object.keys(saved.yearTiers||{}).some(y=>Number(y)<year&&!closedMedals(saved.medals,now).some(m=>m.year===Number(y))))return;
  await db.runTransaction(async tx=>{
    const [profile,user]=await Promise.all([tx.get(ref),tx.get(db.collection('users').doc(uid))]);
    const p=profile.data()||{},u=user.data()||{};
    if(!user.exists||u.isGuest||u.isMerged)return;
    let medals=closedMedals(p.medals,now);
    if(!medals.some(m=>m.year===2026)){
      const [orders,lots]=await Promise.all([tx.get(db.collection('orders').where('userId','==',uid)),tx.get(db.collection('products_inventory'))]);
      const sold=new Set<string>();
      for(const lot of lots.docs)for(const unit of lot.data()?.units||[])if(unit.status==='SOLD'&&unit.soldToOrder)sold.add(String(unit.soldToOrder).replace(/^#+/,''));
      const candidates=orders.docs.filter(doc=>{
        const order=doc.data(),date=Date.parse(String(order.date||''));
        return date>=Date.parse('2026-01-01T00:00:00Z')&&date<LOYALTY_2027_START&&['Entregue','Enviado','Pago','Processamento','Levantamento em Loja'].includes(String(order.status))&&Number.isFinite(Number(order.total))&&Number(order.total)>0;
      });
      const ids=candidates.map(doc=>String(doc.data().id||doc.id).replace(/^#+/,''));
      const unique=new Set(ids.filter(id=>ids.filter(i=>i===id).length===1&&id&&!id.includes('/')));
      const confirmed=await Promise.all(candidates.map(async doc=>{
        const o=doc.data(),id=String(o.id||doc.id).replace(/^#+/,'');
        if(!unique.has(id)||!['Entregue','Enviado','Pago','Levantamento em Loja'].includes(String(o.status)))return null;
        if(sold.has(id))return Number(o.total);
        const receipt=await tx.get(db.collection('loyalty_checkout_receipts_v1').doc(id));
        const proof=receipt.data(),recorded=proof?.recordedAt?.toMillis?.();
        return proof?.orderId===id&&proof?.userId===uid&&recorded<LOYALTY_2027_START&&recorded>=Date.parse('2026-01-01T00:00:00Z')&&Number(proof.totalCents)===Math.round(Number(o.total)*100)?Number(o.total):null;
      }));
      const spend=confirmed.reduce<number>((n,value)=>n+(value??0),0);
      const level=legacy2026Medal(spend,u.tier,confirmed.every(value=>value!==null));
      if(level)medals=appendAnnualAchievement(medals,2026,level);
    }
    for(const [key,value] of Object.entries(p.yearTiers||{})){
      const y=Number(key),level=achievementLevel(value);
      if(y>=2027&&y<year&&level)medals=appendAnnualAchievement(medals,y,level);
    }
    if(medals.length===closedMedals(p.medals,now).length)return;
    tx.set(ref,{medals},{merge:true});
    tx.set(db.collection('loyalty_achievement_audit_v1').doc(),{userId:uid,source:'annual-close',medals,confirmedAt:FieldValue.serverTimestamp()});
  });
}
