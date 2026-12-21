import {accountFor,campaignBlockReason,campaignOpens,LEVELS,orderEconomics,referralState,type LoyaltyDemo,type DemoNotification,type DemoNotificationKind,DEMO_NOTIFICATION_KINDS,type LoyaltySettings,type Campaign,type DemoOrder} from './loyaltyPreview';

const nonNegative=(x:number)=>Number.isSafeInteger(x)&&x>=0&&x<=100000000;
const formatCoins=(c:number)=>new Intl.NumberFormat('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2}).format(c/100);
export type MarginScenario={subtotal:number;productCost:number;shippingPaid:number;shippingCost:number;merchandiseDiscount:number;shippingDiscount:number};
export function marginAssessment(s:MarginScenario,settings:LoyaltySettings,rewardCoins?:number){
  if (!Object.values(s).every(nonNegative)||s.subtotal===0||s.merchandiseDiscount>s.subtotal||s.shippingDiscount>s.shippingPaid) throw new Error('Indique valores válidos para simular a margem.');
  const paidMerchandise=s.subtotal-s.merchandiseDiscount;
  const paidTotal=paidMerchandise+s.shippingPaid-s.shippingDiscount;
  const contribution=paidTotal-s.productCost-s.shippingCost;
  // Scenario reserves both direct rewards at their maximum rates, assuming eligibility.
  // Actual order assessment uses the snapshotted reward figures instead.
  const projectedReward=paidMerchandise>0&&contribution>0&&contribution*10000/paidMerchandise>=settings.minMarginRate
    ?Math.min(contribution,Math.round(paidMerchandise*settings.personalRate/10000)+(settings.ambassadorEnabled?Math.round(paidMerchandise*settings.referralRate/10000):0)):0;
  const rewards=rewardCoins??projectedReward;
  const net=contribution-rewards;
  const marginRate=paidMerchandise>0?net*10000/paidMerchandise:null;
  return {paidMerchandise,paidTotal,discount:s.merchandiseDiscount+s.shippingDiscount,contribution,rewards,net,marginRate,warning:net<=0||marginRate===null||marginRate<settings.minMarginRate};
}
export function orderMarginAssessment(o:Pick<DemoOrder,'subtotal'|'productCost'|'shippingPaid'|'shippingCost'|'voucherDiscount'|'shippingDiscount'|'coinsUsed'|'campaignDiscount'|'earnPersonal'|'earnReferral'>,settings:LoyaltySettings){
  return marginAssessment({subtotal:o.subtotal,productCost:o.productCost,shippingPaid:o.shippingPaid,shippingCost:o.shippingCost,merchandiseDiscount:o.voucherDiscount+o.coinsUsed+(o.campaignDiscount??0),shippingDiscount:o.shippingDiscount},settings,o.earnPersonal+o.earnReferral);
}
export function ambassadorPerformance(demo:LoyaltyDemo){
  return demo.customers.filter(c=>c.ambassador||demo.customers.some(invited=>invited.invitedBy===c.id)).map(c=>{
    const a=accountFor(demo,c.id);
    let revenue=0,contribution=0,personal=0,commission=0,pending=0,orders=0;
    for(const o of demo.orders.filter(o=>o.referrerId===c.id&&o.status!=='cancelled')){
      const e=orderEconomics(o);
      if(o.status==='confirmed'||o.status==='returned'){
        revenue+=e.paid;contribution+=e.profit;personal+=e.personal;commission+=e.referral;
        if(o.refunded<10000)orders++;
      }else pending+=e.referral;
    }
    return {customer:c,active:demo.settings.ambassadorEnabled&&c.ambassador&&a.level==='Mestre',qualified:a.referredCount,pendingClients:a.pendingReferrals,orders,revenue,contribution,personal,commission,pending,net:contribution-personal-commission};
  }).sort((a,b)=>b.net-a.net);
}

export const demoNotificationEnabled=(demo:LoyaltyDemo,customerId:string,kind:DemoNotificationKind)=>
 demo.notificationPreferences?.[customerId]?.[kind]??(kind!=='news'&&kind!=='stock');
export function setDemoNotificationPreference(demo:LoyaltyDemo,customerId:string,kind:DemoNotificationKind,enabled:boolean):LoyaltyDemo {
 if(!demo.customers.some(c=>c.id===customerId)||!DEMO_NOTIFICATION_KINDS.includes(kind))throw Error('Preferência inválida.');
 return {...demo,notificationPreferences:{...demo.notificationPreferences,[customerId]:{...demo.notificationPreferences?.[customerId],[kind]:enabled}}};
}
export function setAllDemoNotificationPreferences(demo:LoyaltyDemo,customerId:string,enabled:boolean):LoyaltyDemo{
 return DEMO_NOTIFICATION_KINDS.reduce((d,kind)=>setDemoNotificationPreference(d,customerId,kind,enabled),demo);
}
/** Record only transitions, with deterministic per-customer event IDs. No network delivery.
 * Read status and previous notices are preserved when navigating the preview. */
export function recordDemoNotifications(before:LoyaltyDemo,next:LoyaltyDemo):LoyaltyDemo {
 const notifications=[...(next.notifications??before.notifications??[])];
 const seen=new Set(notifications.map(n=>n.id));
 const add=(customerId:string,key:string,kind:DemoNotification['kind'],title:string,message:string)=>{
   const id=customerId+':'+key;
   if(seen.has(id)||!demoNotificationEnabled(next,customerId,kind))return;
   seen.add(id);notifications.unshift({id,customerId,day:next.day,kind,title,message,read:false});
 };
 for(const customer of next.customers){
   const id=customer.id;
   const old=before.customers.some(c=>c.id===id)?accountFor(before,id):undefined;
   const now=accountFor(next,id);
   if(old&&LEVELS.indexOf(now.level)>LEVELS.indexOf(old.level))add(id,'level:'+now.level,'level','Parabéns, subiste de escalão!', 'O teu novo nível é '+now.level+'. Consulta os benefícios que desbloqueaste.');
   for(const c of next.campaigns??[]){
     const previous=before.campaigns?.find(x=>x.id===c.id);
     if(!campaignBlockReason(next,id,c)&&(!previous||campaignBlockReason(before,id,previous))){
       const early=next.day<c.startDay&&next.day>=campaignOpens(now.level,c);
       add(id,'campaign:'+c.id,'campaign',early?'Acesso antecipado disponível':'Nova campanha disponível',c.title+' — consulta as condições em Os teus benefícios.');
     }
   }
   if(now.referral.status==='active'&&old?.referral.status!=='active'&&now.referral.referrer){
     add(id,'welcome:'+id,'referral','Convite confirmado', 'Recebeste '+now.referral.welcomePoints+' AllPoints de boas-vindas.');
     add(now.referral.referrer.id,'qualified:'+id,'referral','Novo cliente recomendado qualificado','Um cliente que convidaste concluiu a primeira compra elegível. A associação ficou ativa.');
   }
 }
 for(const o of next.orders){
   const previous=before.orders.find(x=>x.id===o.id);
   if(o.status!==previous?.status){
     const titles={pending:'Encomenda de teste registada',delivered:'Encomenda de teste entregue',confirmed:'Encomenda de teste confirmada',cancelled:'Encomenda de teste cancelada',returned:'Devolução registada'};
     add(o.customerId,'order:'+o.id+':'+o.status,'order',titles[o.status],'Consulta a encomenda '+o.id+' na simulação.');
   }
   if(o.status==='confirmed'&&previous?.status!=='confirmed'&&previous?.status!=='returned'){
     const e=orderEconomics(o);
     if(e.personal>0)add(o.customerId,'personal:'+o.id,'coins','Recebeste AllCoins',formatCoins(e.personal)+' AllCoins da compra '+o.id+' foram confirmados.');
     if(o.referrerId&&e.referral>0)add(o.referrerId,'referral-coins:'+o.id,'coins','Recompensa de embaixador confirmada',formatCoins(e.referral)+' AllCoins de uma compra recomendada foram atribuídos.');
   }
 }
 for(const r of next.preorderRequests??[]){
   if(r.status==='allocated'&&before.preorderRequests?.find(x=>x.id===r.id)?.status!=='allocated'){
     const title=next.preorderOffers?.find(o=>o.id===r.offerId)?.title??'Produto';
     add(r.customerId,'preorder:'+r.id,'preorder','Unidade de pré-reserva atribuída',title+' — verifica o estado nas pré-reservas de teste.');
   }
 }
 for(const r of next.supportRequests??[]){
   if(r.status==='resolved'&&before.supportRequests?.find(x=>x.id===r.id)?.status!=='resolved')add(r.customerId,'support:'+r.id,'support','Resposta do suporte','O pedido "'+r.subject+'" recebeu resposta. Consulta o atendimento.');
 }
 return {...next,notifications};
}
export function markDemoNotificationsRead(demo:LoyaltyDemo,customerId:string):LoyaltyDemo {
 return {...demo,notifications:(demo.notifications??[]).map(n=>n.customerId===customerId?{...n,read:true}:n)};
}
