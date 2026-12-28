import { createHash } from 'node:crypto';
import { FieldValue, type Firestore, type Transaction, type DocumentData } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { ApiError } from './adminAuth.js';
import { LOYALTY_2027_START } from '../domain/liveLoyalty.js';

// A server transaction is the only award path. A private, deterministic claim
// and the points/history are committed together, so retries cannot award twice.
export const portugalDay = (now: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year:'numeric', month:'2-digit', day:'2-digit' }).format(now);
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const claimRef = (db: Firestore, uid:string, key:string) => db.collection('loyalty_point_claims_v1').doc(hash(uid+'\0'+key));
const account = (user: DocumentData | undefined) => {
  if (!user || user.isGuest || user.isMerged) throw new ApiError(403, 'Conta de cliente inválida.');
  return user;
};
const history = (u: DocumentData) => Array.isArray(u.pointsHistory) ? u.pointsHistory : [];
function award(db:Firestore, tx:Transaction, uid:string, key:string, amount:number, reason:string, now:number) {
  const event={id:'claim-'+hash(uid+'\0'+key),date:new Date(now).toISOString(),amount,reason};
  tx.create(claimRef(db,uid,key),{uid, key, ...event});
  tx.update(db.collection('users').doc(uid),{loyaltyPoints:FieldValue.increment(amount),pointsHistory:FieldValue.arrayUnion(event)});
  return amount;
}
export function birthdayEligible(value: unknown, now: number): boolean {
  const date=String(value||'').slice(0,10), today=portugalDay(now);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>=today||!Number.isFinite(Date.parse(date)))return false;
  return new Date(date+'T00:00:00Z').toISOString().slice(0,10)===date && date.slice(5)===today.slice(5);
}
export function purchasedProduct(order:DocumentData, productId:number) {
  return order.status==='Entregue' && Array.isArray(order.items) && order.items.some((i:any)=>i&&typeof i==='object'&&Number(i.productId)===productId&&Number(i.quantity)>0);
}
export async function claimPersonalPoints(db:Firestore, uid:string, kind:'share'|'birthday', productId:unknown, now=Date.now()) {
  const day=portugalDay(now), key=kind==='share'?'share:'+day:'birthday:'+day.slice(0,4);
  return db.runTransaction(async tx=>{
    const [u,c]=await Promise.all([tx.get(db.collection('users').doc(uid)),tx.get(claimRef(db,uid,key))]);
    const user=account(u.data());
    if(c.exists)return {awarded:0};
    if(kind==='share'){
      if(!Number.isSafeInteger(productId)||Number(productId)<=0)throw new ApiError(400,'Produto inválido.');
      const catalog=await tx.get(db.collection('products_public').doc(String(productId)));
      if(!catalog.exists||catalog.data()?.isPrivate)throw new ApiError(400,'Produto indisponível.');
      const last=Date.parse(String(user.lastShareDate||''));
      if(Number.isFinite(last)&&portugalDay(last)===day)return {awarded:0};
      const awarded=award(db,tx,uid,key,5,'Partilha de Produto Diária',now);
      tx.update(u.ref,{lastShareDate:new Date(now).toISOString()});
      return {awarded};
    }
    if(!birthdayEligible(user.birthday,now)||history(user).some((item:any)=>/anivers[aá]rio/i.test(String(item.reason))&&String(item.date).startsWith(day.slice(0,4))))return {awarded:0};
    return {awarded:award(db,tx,uid,key,100,'Bónus de aniversário',now)};
  });
}
function photoPath(url:string, uid:string, bucket:string) {
  try {
    const u=new URL(url), prefix='/v0/b/'+bucket+'/o/';
    if(u.origin!=='https://firebasestorage.googleapis.com'||!u.pathname.startsWith(prefix)||u.searchParams.get('alt')!=='media')return null;
    const path=decodeURIComponent(u.pathname.slice(prefix.length));
    return path.startsWith('reviews/'+uid+'/')&&/^[a-zA-Z0-9_-]+\.jpg$/.test(path.slice(('reviews/'+uid+'/').length))?path:null;
  }catch{return null;}
}
async function verifyPhotos(images:string[],uid:string) {
  if(!images.length)return true;
  const bucket=getStorage().bucket('allshop-store-70851.firebasestorage.app');
  for(const image of images){
    const path=photoPath(image,uid,bucket.name);
    if(!path)return false;
    const [metadata]=await bucket.file(path).getMetadata().catch(()=>[null]);
    const token=new URL(image).searchParams.get('token');
    if(!metadata||metadata.contentType!=='image/jpeg'||Number(metadata.size)>3*1024*1024||!token||!String(metadata.metadata?.firebaseStorageDownloadTokens||'').split(',').includes(token))return false;
  }
  return true;
}
export async function submitProductReview(db:Firestore,uid:string,input:Record<string,unknown>,now=Date.now(),photos=verifyPhotos) {
  const productId=Number(input.productId),rating=Number(input.rating);
  const comment=typeof input.comment==='string'?input.comment.trim():'';
  const images=Array.isArray(input.images)?input.images:[];
  if(!Number.isSafeInteger(productId)||productId<=0||!Number.isInteger(rating)||rating<1||rating>5||!comment||comment.length>5000||images.length>3||new Set(images).size!==images.length||images.some(x=>typeof x!=='string'||x.length>2000))throw new ApiError(400,'Avaliação inválida.');
  if(!await photos(images,uid))throw new ApiError(400,'Não foi possível validar as fotografias.');
  const key='review:'+productId;
  return db.runTransaction(async tx=>{
    const [u,c,orders,reviews]=await Promise.all([tx.get(db.collection('users').doc(uid)),tx.get(claimRef(db,uid,key)),tx.get(db.collection('orders').where('userId','==',uid)),tx.get(db.collection('reviews').where('userId','==',uid))]);
    const user=account(u.data());
    if(c.exists||reviews.docs.some(d=>Number(d.data().productId)===productId))throw new ApiError(409,'Já avaliaste este produto.');
    if(!orders.docs.some(d=>purchasedProduct(d.data(),productId)))throw new ApiError(403,'A avaliação exige uma compra entregue deste produto.');
    const name=String(user.name||'Cliente').trim().slice(0,120),parts=name.split(/\s+/);
    const review={id:'review-'+hash(uid+'\0'+productId),productId,userId:uid,userName:parts.length>1?parts[0]+' '+parts.at(-1)!.charAt(0)+'.':name,rating,comment,date:new Date(now).toISOString(),images,verifiedPurchase:true};
    tx.create(db.collection('reviews').doc(review.id),review);
    return {review,awarded:award(db,tx,uid,key,images.length?30:15,images.length?'Avaliação de Produto (com foto)':'Avaliação de Produto',now)};
  });
}
export async function claimLegacyInvite(db:Firestore,uid:string,referrer:string,authCreatedAt:number,verified:boolean,now=Date.now()) {
  if(now>=LOYALTY_2027_START||!verified||!Number.isFinite(authCreatedAt)||authCreatedAt>now||now-authCreatedAt>7*86400000||!referrer||referrer===uid||referrer.length>128||referrer.includes('/'))throw new ApiError(400,'O convite antigo exige registo recente e email verificado, até ao fim de 2026.');
  const key='legacy-invite';
  return db.runTransaction(async tx=>{
    const [u,a,c]=await Promise.all([tx.get(db.collection('users').doc(uid)),tx.get(db.collection('users').doc(referrer)),tx.get(claimRef(db,uid,key))]);
    const user=account(u.data());account(a.data());
    if(c.exists||history(user).some((item:any)=>/boas.vindas.*convite/i.test(String(item.reason))))return {awarded:0};
    award(db,tx,referrer,'legacy-referral:'+uid,50,'Convidou um novo amigo',now);
    return {awarded:award(db,tx,uid,key,25,'Bónus de Boas-Vindas (Convite)',now)};
  });
}
