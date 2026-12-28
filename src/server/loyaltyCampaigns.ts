import { loyaltyWritesEnabled } from './loyaltyActivation.js';
import type { Firestore, Transaction, DocumentData } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';
import { campaignAccess, normalizeLoyaltyCampaign, verifiedCampaignTier } from '../domain/loyaltyCampaign.js';
import { LOYALTY_PROFILE_COLLECTION } from '../domain/loyaltyProfile.js';
export const campaignUsageRef=(db:Firestore,couponId:string,uid:string)=>db.collection('loyalty_campaign_usage_v1').doc(createHash('sha256').update(couponId+'\0'+uid).digest('hex'));
export async function checkCampaign(db:Firestore, couponId:string, data:DocumentData, uid:string, tx?:Transaction, now=Date.now()) {
  const campaign=normalizeLoyaltyCampaign(data.loyaltyCampaign);
  if(!campaign||!loyaltyWritesEnabled())return null;
  const get=(ref:FirebaseFirestore.DocumentReference)=>tx?tx.get(ref):ref.get();
  const usage=campaignUsageRef(db,couponId,uid);
  const [profile,user,uses]=await Promise.all([get(db.collection(LOYALTY_PROFILE_COLLECTION).doc(uid)),get(db.collection('users').doc(uid)),get(usage)]);
  const used=Number(uses.data()?.count||0);
  const level=verifiedCampaignTier(profile.data(),user.data()?.tier,now);
  const access=user.exists&&!user.data()?.isGuest&&!user.data()?.isMerged&&data.isActive===true&&(!data.userId||data.userId===uid)&&(!data.maxUsages||Number(data.usageCount||0)<data.maxUsages)?campaignAccess(campaign,level,used,now):null;
  return {campaign,access,used,usage};
}
