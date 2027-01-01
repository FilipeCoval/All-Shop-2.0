import { couponAvailable, couponHolderAllowed, couponUsageLimit } from '../../domain/couponPolicy.js';
import { claimPersonalPoints, submitProductReview, claimLegacyInvite } from '../loyaltyLegacyPoints.js';
import { loyaltyMedalsWritesEnabled, loyaltyProgramStatus } from '../loyaltyActivation.js';
import { closeAnnualForCustomer } from '../loyaltyAnnual.js';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { loadWallet, setAmbassador } from '../loyaltyWallet.js';
import { checkCampaign } from '../loyaltyCampaigns.js';
import { getAuth } from 'firebase-admin/auth';
import { ApiError, requireAdmin, requirePost } from '../adminAuth.js';
import { getAdminDb } from '../firebaseAdmin.js';
import { appendAnnualAchievement, achievementLevel } from '../../domain/annualAchievements.js';
import { closedMedals, loyaltyYear, LOYALTY_PROFILE_COLLECTION, publicMedals } from '../../domain/loyaltyProfile.js';
const validId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 180 && !id.includes('/');
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!requirePost(req, res)) return;
  if (req.body?.action === 'program_status') return res.json({ success: true, program: loyaltyProgramStatus() });
  const db = getAdminDb(), profiles = db.collection(LOYALTY_PROFILE_COLLECTION);
  const action = req.body?.action;
  // Exact-code lookup only. Do not return the issuer, document ID, or any
  // other customer's voucher history. This does not consume a voucher.
  if (action === 'lookup_coupon') {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!code || code.length > 80) throw new ApiError(400, 'Cupão inválido.');
    const authorization = String(req.headers.authorization || '');
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
    const identity = token ? await getAuth().verifyIdToken(token).catch(() => null) : null;
    if (authorization && !identity) throw new ApiError(401, 'A sessão expirou. Inicia sessão novamente.');
    const result = await db.collection('coupons').where('code', '==', code).limit(1).get();
    if (result.empty) throw new ApiError(404, 'Cupão inválido. Verifica se copiaste corretamente.');
    const doc = result.docs[0], data = doc.data();
    if (!couponHolderAllowed(data, identity?.uid)) throw new ApiError(409, 'Este cupão é exclusivo de outro cliente.');
    if (!couponAvailable(data)) throw new ApiError(409, 'Este cupão já não está disponível ou já foi utilizado.');
    let campaign;
    if (data.loyaltyCampaign) {
      if (!identity) throw new ApiError(401, 'Inicia sessão para usar esta campanha.');
      const check = await checkCampaign(db, doc.id, data, identity.uid);
      if (!check?.access) throw new ApiError(409, 'Esta campanha não está disponível para o teu escalão ou já atingiste o limite.');
      campaign = check.campaign;
    }
    return res.json({ success: true, coupon: {
      code, type: data.type, value: data.value, minPurchase: Number(data.minPurchase || 0),
      maxDiscount: data.maxDiscount || null, validProductId: data.validProductId || null,
      isActive: true, usageCount: 0, maxUsages: couponUsageLimit(data) ?? null,
      ...(campaign ? { loyaltyCampaign: campaign } : {}),
    } });
  }
  if (action === 'review_badges') {
    const ids = Array.isArray(req.body?.reviewIds) ? [...new Set(req.body.reviewIds.filter(validId))].slice(0, 100) : [];
    if (!ids.length) return res.json({ success: true, badges: {} });
    const reviews = await db.getAll(...ids.map(id => db.collection('reviews').doc(id as string)));
    const uids = [...new Set(reviews.filter(review => review.exists).map(review => review.data()?.userId).filter(validId))];
    const records = uids.length ? await db.getAll(...uids.map(uid => profiles.doc(uid))) : [];
    const byUid = new Map(records.map(record => [record.id, publicMedals(record.data())]));
    return res.json({ success: true, badges: Object.fromEntries(reviews.map(review => [review.id, byUid.get(review.data()?.userId) ?? []])) });
  }
  if (['claim_share','claim_birthday','submit_review','claim_legacy_invite'].includes(action)) {
    if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') throw new ApiError(409, 'As atribuições reais estão protegidas neste ambiente.');
    const token=String(req.headers.authorization||'').match(/^Bearer\s+(.+)$/i)?.[1];
    const identity=token?await getAuth().verifyIdToken(token).catch(()=>null):null;
    if(!identity)throw new ApiError(401,'Inicia sessão para continuar.');
    if(action==='submit_review')return res.json({success:true,...await submitProductReview(db,identity.uid,req.body)});
    if(action==='claim_legacy_invite'){const user=await getAuth().getUser(identity.uid);return res.json({success:true,...await claimLegacyInvite(db,identity.uid,String(req.body.referrer||''),Date.parse(user.metadata.creationTime),user.emailVerified)});}
    return res.json({success:true,...await claimPersonalPoints(db,identity.uid,action==='claim_share'?'share':'birthday',req.body.productId)});
  }
  if (action === 'my_profile' || action === 'set_visibility' || action === 'my_campaigns' || action === 'check_campaign' || action === 'my_wallet' || action === 'set_ambassador') {
    const token = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];
    const identity = token ? await getAuth().verifyIdToken(token).catch(() => null) : null;
    if (!identity) throw new ApiError(401, 'Inicia sessão para consultar as tuas conquistas.');
    if(action==='my_profile'||action==='my_campaigns')await closeAnnualForCustomer(db,identity.uid);
    if(action==='my_wallet'||action==='set_ambassador'){if(action==='set_ambassador'){if(typeof req.body.active!=='boolean')throw new ApiError(400,'Preferência inválida.');try{await setAmbassador(db,identity.uid,req.body.active);}catch(e){throw new ApiError(409,e instanceof Error?e.message:'Não foi possível alterar a adesão.');}}return res.json({success:true,wallet:await loadWallet(db,identity.uid)});}
    if(action==='my_campaigns'||action==='check_campaign'){
      const coupons=action==='check_campaign'?await db.collection('coupons').where('code','==',String(req.body.code||'').trim().toUpperCase()).limit(1).get():await db.collection('coupons').where('isActive','==',true).get();
      const available=await Promise.all(coupons.docs.filter(doc=>!!doc.data().loyaltyCampaign).map(async doc=>{
        const data=doc.data(),check=await checkCampaign(db,doc.id,data,identity.uid).catch(()=>null);
        if(!check?.access)return null;
        return {id:doc.id,code:data.code,type:data.type,value:data.value,minPurchase:data.minPurchase||0,maxDiscount:data.maxDiscount||null,validProductId:data.validProductId||null,loyaltyCampaign:check.campaign,access:check.access,remaining:check.campaign.perCustomerLimit-check.used,isActive:true};
      }));
      return res.json({success:true,campaigns:available.filter(Boolean)});
    }
    const ref = profiles.doc(identity.uid);
    if (action === 'set_visibility') {
      if (typeof req.body.showAchievements !== 'boolean') throw new ApiError(400, 'Preferência inválida.');
      await ref.set({ showAchievements: req.body.showAchievements }, { merge: true });
    }
    const data = (await ref.get()).data();
    return res.json({ success: true, profile: { medals: closedMedals(data?.medals), showAchievements: data?.showAchievements !== false } });
  }
  const admin = await requireAdmin(req);
  if(action==='admin_wallets'){
    const records=await profiles.get();
    return res.json({success:true,program:loyaltyProgramStatus(),wallets:Object.fromEntries(records.docs.map(doc=>{const p=doc.data();return [doc.id,{balanceCents:Number(p.balanceCents||0),tier:p.activeTierConfirmed?p.activeTier:null,contributionCents:Number(p.contributionCents||0),ambassadorActive:p.ambassadorActive===true&&p.activeTier==='Mestre',referredCustomers:Number(p.referredCustomers||0),pendingReferrals:Number(p.pendingReferrals||0),referredPaidCents:Number(p.referredPaidCents||0),referredCoinsCents:Number(p.referredCoinsCents||0)}];}))});
  }
  if (action === 'admin_medals') {

    const records = await profiles.get();
    return res.json({ success: true, canConfirmMedals:loyaltyMedalsWritesEnabled(), medals: Object.fromEntries(records.docs.map(doc => [doc.id, closedMedals(doc.data().medals)])) });
  }
  if(action==='auto_close_medals'){
    if(!loyaltyMedalsWritesEnabled()||loyaltyYear()<=2026)throw new ApiError(409,'O ano ainda não terminou ou o ambiente é de teste.');
    const ids=req.body?.userIds;
    if(!Array.isArray(ids)||ids.length===0||ids.length>3||!ids.every(validId))throw new ApiError(400,'Seleciona até três contas.');
    const results:Record<string,unknown>={};
    for(const uid of new Set<string>(ids)){await closeAnnualForCustomer(db,uid);results[uid]=closedMedals((await profiles.doc(uid).get()).data()?.medals);}
    return res.json({success:true,medals:results});
  }
  if (action === 'confirm_medal') {
    if (!loyaltyMedalsWritesEnabled()) throw new ApiError(409, 'A confirmação definitiva está protegida neste ambiente.');
    const { userId, year, level } = req.body;
    const valid = achievementLevel(level);
    if (!validId(userId) || !valid || !Number.isInteger(year) || year < 2026 || year >= loyaltyYear() ||
      (year === 2026 && !['Bronze','Prata','Ouro'].includes(valid))) throw new ApiError(400, 'A conquista é inválida ou o ano ainda não terminou.');
    const ref = profiles.doc(userId);
    const medals = await db.runTransaction(async tx => {
      const [snapshot, user] = await Promise.all([tx.get(ref), tx.get(db.collection('users').doc(userId))]);
      if (!user.exists || user.data()?.isGuest || user.data()?.isMerged) throw new ApiError(400, 'Conta de cliente inválida.');
      const previous = closedMedals(snapshot.data()?.medals);
      const old = previous.find(medal => medal.year === year);
      if (old && old.level !== valid) throw new ApiError(409, 'Este ano já possui uma conquista definitiva.');
      if (old) return previous;
      const next = appendAnnualAchievement(previous, year, valid);
      tx.set(ref, { medals: next }, { merge: true });
      tx.create(db.collection('loyalty_achievement_audit_v1').doc(), { userId, year, level: valid, confirmedBy: admin.uid, confirmedAt: new Date().toISOString() });
      return next;
    });
    return res.json({ success: true, medals });
  }
  throw new ApiError(400, 'Operação inválida.');
}
