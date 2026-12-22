import type { AdminAuditEntry, AdminOrder, AdminOrderItem, AdminSnapshot } from '../adminTypes';

export const RECAP_YEAR = 2026;
export const MONTHS = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
export type RecapAdmin = 'filipe' | 'colega';
export type RecapProfile = RecapAdmin | 'loja';
export const ADMIN_IDENTITIES: Record<RecapAdmin,{ aliases:string[]; label:string }> = {
  filipe: { aliases: ['admin1','filipecoval90@gmail.com','filipe_coval_90@hotmail.com'], label:'Filipe' },
  colega: { aliases: ['admin2','mcpoleca@gmail.com'], label:'Rodrigo' },
};
const normalized = (v:unknown) => typeof v==='string' ? v.trim().toLowerCase() : '';
const orderKey = (v:unknown) => normalized(v).replace(/^#/,'');
const validNumber = (v:unknown):number|null => typeof v==='number' && Number.isFinite(v) ? v : null;
const dateValue = (v:unknown):number|null => {
  if(typeof v==='string' || typeof v==='number') { const ms=new Date(v).getTime(); return Number.isFinite(ms)?ms:null; }
  if(v instanceof Date) return Number.isFinite(v.getTime())?v.getTime():null;
  if(v && typeof v==='object' && 'seconds' in v && typeof v.seconds==='number') return Number.isFinite(v.seconds)?v.seconds*1000:null;
  return null;
};
const partsFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Lisbon',year:'numeric',month:'numeric'});
const period = (ms:number) => {
  const values=Object.fromEntries(partsFormat.formatToParts(new Date(ms)).map(p=>[p.type,p.value]));
  return {year:Number(values.year),month:Number(values.month)-1};
};
export function adminFromAlias(v:unknown):RecapAdmin|null{
  const value=normalized(v);
  return (Object.keys(ADMIN_IDENTITIES) as RecapAdmin[]).find(id=>ADMIN_IDENTITIES[id].aliases.includes(value))??null;
}
type EvidenceOrder=AdminOrder & {createdManually?:boolean;manualOrderCreatedBy?:string};
type EvidenceAudit=AdminAuditEntry & {adminId?:string};
type RecapInput=Pick<AdminSnapshot,'orders'|'audit'|'products'|'users'|'afterSales'|'storeReviews'>;
export type ProductCount={name:string;quantity:number;category?:string;image?:string;photos?:string[]};
type OrderRow={order:AdminOrder;month:number;owner:RecapAdmin|null;manual:RecapAdmin|null;prepared:RecapAdmin|null;valueCents:number|null;items:ProductCount[];customer:string|null};
export type RecapMetrics={
  orders:number;units:number;customers:number;valueCents:number;knownValues:number;returningCustomers:number;
  products:ProductCount[];categories:ProductCount[];months:number[];bestMonth:number|null;
  prepared:number;manual:number;missingItems:number;
};
export type AccountRecap={
  metrics:RecapMetrics; accounts:number; lifetimeSpentCents:number|null; balance:number|null;
  tiers:string[]; credited:number; debited:number;
};
const cents=(v:number)=>Math.round(v*100);
const single=(set:Set<RecapAdmin>|undefined):RecapAdmin|null=>set?.size===1?[...set][0]:null;
const recordEvidence=(map:Map<string,Set<RecapAdmin>>,key:string,actor:RecapAdmin|null)=>{
  if(!key||!actor)return;
  const values=map.get(key)??new Set<RecapAdmin>();values.add(actor);map.set(key,values);
};
// Reuse existing product images only; omit placeholders or unsupported URLs.
export function recapPhotoCandidates(...sources:unknown[]):string[]{
  const photos:string[]=[];
  for(const raw of sources){
    if(typeof raw!=='string')continue;
    const url=raw.trim();
    if(!url||/(placeholder\.|placehold\.|via\.placeholder|dummyimage\.|picsum\.photos)/i.test(url))continue;
    if((/^https:\/\//i.test(url)||/^\/(?!\/)[^\s]+$/.test(url))&&!photos.includes(url))photos.push(url);
  }
  return photos.slice(0,8);
}
export function recapPhoto(...sources:unknown[]):string|undefined{return recapPhotoCandidates(...sources)[0];}
const sortedCounts=(map:Map<string,ProductCount>)=>[...map.values()].sort((a,b)=>b.quantity-a.quantity||a.name.localeCompare(b.name,'pt'));
function metrics(rows:OrderRow[],id?:RecapAdmin):RecapMetrics{
  const result:RecapMetrics={orders:rows.length,units:0,customers:0,valueCents:0,knownValues:0,returningCustomers:0,products:[],categories:[],months:Array(12).fill(0),bestMonth:null,prepared:0,manual:0,missingItems:0};
  const products=new Map<string,ProductCount>(),categories=new Map<string,ProductCount>(),customers=new Map<string,number>();
  rows.forEach(r=>{
    result.months[r.month]++;
    if(r.customer)customers.set(r.customer,(customers.get(r.customer)??0)+1);
    if(r.valueCents!==null){result.valueCents+=r.valueCents;result.knownValues++;}
    if(!r.items.length)result.missingItems++;
    r.items.forEach(item=>{
      result.units+=item.quantity;
      const key=normalized(item.name),p=products.get(key)??{...item,quantity:0};
      p.quantity+=item.quantity;
      p.photos=recapPhotoCandidates(...(p.photos??[p.image]),...(item.photos??[item.image]));
      p.image=p.photos[0];products.set(key,p);
      if(item.category){const k=normalized(item.category),category=categories.get(k)??{name:item.category,quantity:0};category.quantity+=item.quantity;categories.set(k,category);}
    });
    if(id&&r.prepared===id)result.prepared++;
    if(id&&r.manual===id)result.manual++;
  });
  result.customers=customers.size;result.returningCustomers=[...customers.values()].filter(count=>count>=2).length;result.products=sortedCounts(products);result.categories=sortedCounts(categories);
  const max=Math.max(...result.months);result.bestMonth=max>0?result.months.indexOf(max):null;
  return result;
}
export function buildAnnualRecap(data:RecapInput,year=RECAP_YEAR,now=new Date()){
  // Use store-local calendar dates and a cutoff that cannot include the future.
  const asOf=new Date(Math.min(now.getTime(),Date.UTC(year,11,31,23,59,59,999)));
  const nowMs=asOf.getTime();
  const isInPeriod=(v:unknown):boolean=>{const ms=dateValue(v);return ms!==null&&ms<=nowMs&&period(ms).year===year;};
  const uidEvidence=new Map<string,Set<RecapAdmin>>(),manualEvidence=new Map<string,Set<RecapAdmin>>(),prepEvidence=new Map<string,Set<RecapAdmin>>();
  for(const u of data.users??[])recordEvidence(uidEvidence,normalized(u.id),adminFromAlias(u.email));
  for(const entry of (data.audit??[]) as EvidenceAudit[]){
    if(entry.actorType && entry.actorType!=='ADMIN')continue;
    const person=adminFromAlias(entry.adminEmail),ms=dateValue(entry.createdAt);
    // Identity aliases may be known from other years; future or undated actions cannot establish order ownership.
    if(ms!==null&&ms<=nowMs)recordEvidence(uidEvidence,normalized(entry.adminId),person);
    if(ms===null||ms>nowMs||normalized(entry.targetType)!=='encomenda')continue;
    if(entry.action==='create_manual_order')recordEvidence(manualEvidence,orderKey(entry.targetId),person);
    if(entry.action==='fulfill_order')recordEvidence(prepEvidence,orderKey(entry.targetId),person);
  }
  const customerByUid=new Map((data.users??[]).map(u=>[normalized(u.id),normalized(u.email)]));
  const catalog=new Map(data.products.map(p=>[p.id,p]));
  const refundAdjustments=new Map<string,number>(),seenMovements=new Set<string>();
  for(const record of data.afterSales??[]){
    for(const entry of record.money??[]){
      const ms=dateValue(entry.confirmedAt??entry.date);
      if(entry.status!=='CONFIRMED'||ms===null||ms>nowMs||period(ms).year>year||!['CUSTOMER_REFUND','CUSTOMER_PAYMENT'].includes(entry.kind)||seenMovements.has(record.id+':'+entry.id))continue;
      const amount=validNumber(entry.amount);
      if(amount===null||amount<0)continue;
      seenMovements.add(record.id+':'+entry.id);
      const delta=cents(amount)*(entry.kind==='CUSTOMER_REFUND'?-1:1)*(entry.reversalOf?-1:1);
      const key=orderKey(record.orderId);refundAdjustments.set(key,(refundAdjustments.get(key)??0)+delta);
    }
  }
  const allRows:OrderRow[]=[],placedRows:OrderRow[]=[],seenOrders=new Set<string>(),seenPlaced=new Set<string>();
  let undatedDelivered=0;
  for(const order of data.orders as EvidenceOrder[]){
    const delivered=order.status==='Entregue';
    // The customer's year follows orders placed, not logistics. Pending payment
    // is an order, but an unconfirmed draft, cancellation or full return is not.
    const placed=!order.awaitingCustomerConfirmation&&['Pendente','Processamento','Pago','Enviado','Entregue','Reclamação','Levantamento em Loja'].includes(order.status);
    if(!delivered&&!placed)continue;
    if(order.preorder?.kind==='PREORDER'&&order.preorder.status&&order.preorder.status!=='FULFILLED')continue;
    const ms=dateValue(order.date),key=orderKey(order.id);
    if(ms===null){if(delivered)undatedDelivered++;continue;}
    if(!key||!isInPeriod(order.date))continue;
    const addDelivered=delivered&&!seenOrders.has(key),addPlaced=placed&&!seenPlaced.has(key);
    if(!addDelivered&&!addPlaced)continue;
    const creator=order.createdManually?adminFromAlias(order.manualOrderCreatedBy)??single(uidEvidence.get(normalized(order.manualOrderCreatedBy))):null;
    const manualVotes=new Set(manualEvidence.get(key)??[]);if(creator)manualVotes.add(creator);
    const manual=single(manualVotes);
    const prepVotes=new Set(prepEvidence.get(key)??[]);const prepDirect=adminFromAlias(order.fulfilledBy);if(prepDirect)prepVotes.add(prepDirect);
    const prepared=single(prepVotes);
    // One owner per delivered order. Manual entry is stronger evidence than preparation.
    // Contradictory manual creation evidence is not silently overridden.
    const owner=manualVotes.size>1?null:manual??prepared;
    const items:ProductCount[]=[];
    for(const raw of Array.isArray(order.items)?order.items:[]){
      if(!raw||typeof raw!=='object')continue;
      const item=raw as AdminOrderItem,q=validNumber(item.quantity??1);
      if(q===null||q<=0||!Number.isInteger(q))continue;
      const product=catalog.get(Number(item.productId));
      const name=item.name?.trim()||product?.name;
      if(!name)continue;
      const category=product?.category?.trim();
      const variant=Array.isArray(product?.variants)?product.variants.find(v=>normalized(v?.name)===normalized(item.selectedVariant)):undefined;
      // The exact variant and current catalogue are preferred over dated checkout snapshots.
      // Keep other genuine images of the same item as fallbacks for failed image loads.
      const photos=recapPhotoCandidates(variant?.image,product?.image,...(Array.isArray(product?.images)?product.images:[]),item.image);
      items.push({name,quantity:q,category,image:photos[0],photos});
    }
    const value=validNumber(order.total);
    const uid=normalized(order.userId),email=customerByUid.get(uid)||normalized(order.shippingInfo?.email);
    const row:OrderRow={order,month:period(ms).month,owner,manual,prepared,valueCents:value===null?null:Math.max(0,cents(value)+(refundAdjustments.get(key)??0)),items,customer:email?'email:'+email:uid?'uid:'+uid:null};
    if(addDelivered){seenOrders.add(key);allRows.push(row);}
    if(addPlaced){seenPlaced.add(key);placedRows.push(row);}
  }
  const store=metrics(allRows);
  const admins=Object.fromEntries((Object.keys(ADMIN_IDENTITIES) as RecapAdmin[]).map(id=>{
    const recap=metrics(allRows.filter(r=>r.owner===id),id);
    // Activity counts include preparation of an order registered by the other person.
    recap.prepared=allRows.filter(r=>r.prepared===id).length;recap.manual=allRows.filter(r=>r.manual===id).length;
    return [id,recap];
  })) as Record<RecapAdmin,RecapMetrics>;
  // Account history is independent of the admin who created/prepared the order.
  const realAccountId=(email:unknown)=>normalized(email).includes('@')?adminFromAlias(email):null;
  const accountUsers=(data.users??[]).filter(u=>!u.isMerged&&realAccountId(u.email));
  const accountUidEvidence=new Map<string,Set<RecapAdmin>>();
  for(const u of accountUsers)recordEvidence(accountUidEvidence,normalized(u.id),realAccountId(u.email));
  const accountOwner=(order:AdminOrder):RecapAdmin|null=>{
    const fromUid=single(accountUidEvidence.get(normalized(order.userId)));
    const fromEmail=realAccountId(order.shippingInfo?.email);
    if(fromUid&&fromEmail&&fromUid!==fromEmail)return null;
    return fromUid??fromEmail;
  };
  const accounts=Object.fromEntries((Object.keys(ADMIN_IDENTITIES) as RecapAdmin[]).map(id=>{
    const users=[...new Map(accountUsers.filter(u=>realAccountId(u.email)===id).map(u=>[u.id,u])).values()];
    const spent=users.map(u=>validNumber(u.totalSpent)).filter((v):v is number=>v!==null);
    const balances=users.map(u=>validNumber(u.loyaltyPoints)).filter((v):v is number=>v!==null);
    const history=users.flatMap(u=>u.pointsHistory??[]).filter(r=>isInPeriod(r.date));
    const account:AccountRecap={
      metrics:metrics(placedRows.filter(r=>accountOwner(r.order)===id)),
      accounts:users.length,
      lifetimeSpentCents:spent.length?spent.reduce((sum,v)=>sum+cents(v),0):null,
      balance:balances.length?balances.reduce((sum,v)=>sum+v,0):null,
      tiers:[...new Set(users.map(u=>u.tier?.trim()||'Bronze'))],
      credited:history.reduce((sum,r)=>sum+Math.max(0,validNumber(r.amount)??0),0),
      debited:history.reduce((sum,r)=>sum+Math.max(0,-(validNumber(r.amount)??0)),0),
    };
    return [id,account];
  })) as Record<RecapAdmin,AccountRecap>;
  const assigned=admins.filipe.orders+admins.colega.orders;
  const ratings=(data.storeReviews??[]).filter(r=>isInPeriod(r.date)&&Number.isFinite(r.overall)&&r.overall>=1&&r.overall<=5).map(r=>r.overall);
  const points=(data.users??[]).flatMap(u=>u.pointsHistory??[]).filter(r=>isInPeriod(r.date)&&typeof r.amount==='number'&&Number.isFinite(r.amount)&&r.amount>0).reduce((s,r)=>s+(r.amount??0),0);
  const colleagueName=data.users?.find(u=>adminFromAlias(u.email)==='colega'&&u.name?.trim())?.name?.trim();
  return {year,asOf,store,admins,accounts,assigned,unassigned:store.orders-assigned,undatedDelivered,ratings:ratings.length,rating:ratings.length?ratings.reduce((a,b)=>a+b,0)/ratings.length:null,points,labels:{filipe:'Filipe',colega:colleagueName||'Rodrigo',loja:'All-Shop'}};
}
export type AnnualRecap=ReturnType<typeof buildAnnualRecap>;
