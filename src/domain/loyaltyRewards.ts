import { ACHIEVEMENT_LEVELS, achievementLevel, type AchievementLevel } from './annualAchievements.js';
import { CONTRIBUTION_TARGETS, INVITE_MINIMUM_CENTS, MINIMUM_MARGIN_RATE } from './liveLoyalty.js';
import { progressBetween } from './loyaltyJourney.js';
import { closedMedals } from './loyaltyProfile.js';

export const safeCents = (n: unknown) => Number.isSafeInteger(n) ? Number(n) : 0;
export const rank = (level: unknown) => Math.max(0, ACHIEVEMENT_LEVELS.indexOf(achievementLevel(level) ?? 'Bronze'));
export const legacyLevel = (value: unknown): AchievementLevel => ACHIEVEMENT_LEVELS[Math.min(2,rank(value))];
export const greaterTier = (a: unknown,b: unknown): AchievementLevel => ACHIEVEMENT_LEVELS[Math.max(rank(a),rank(b))];
export const loyaltyMultiplier=(tier:unknown)=>rank(tier)>=2?1.5:rank(tier)===1?1.25:1;

export type WalletProfile = {
  activeTier?: AchievementLevel; activeTierConfirmed?: boolean; legacyTier?: AchievementLevel; medals?: unknown;
  balanceCents?: number; contributionCents?: number; confirmedPaidCents?: number; confirmedOrders?: number;
  ambassadorActive?: boolean; ambassadorCode?: string; referrerUid?: string; qualifiedOrderId?: string|null;
  referredCustomers?: number; referredPaidCents?: number; referredCoinsCents?: number; pendingReferrals?: number;
  yearTiers?: Record<string,AchievementLevel>;
};
export function earnedTier(profile:WalletProfile, now=Date.now()):AchievementLevel{
  const baseline=closedMedals(profile.medals,now).reduce<AchievementLevel>((level,medal)=>greaterTier(level,medal.level),legacyLevel(profile.legacyTier));
  let tier=greaterTier(baseline, safeCents(profile.confirmedPaidCents)>=60000?'Ouro':safeCents(profile.confirmedPaidCents)>=25000?'Prata':'Bronze');
  if(rank(tier)>=2)for(const [level,target] of Object.entries(CONTRIBUTION_TARGETS))if(safeCents(profile.contributionCents)>=target)tier=greaterTier(tier,level);
  return tier;
}
export function saleRewards(paidCents:number,contributionCents:number,personal:boolean,ambassador:boolean){
  if(!Number.isSafeInteger(paidCents)||!Number.isSafeInteger(contributionCents)||paidCents<=0)return {personal:0,referral:0};
  const own=personal?Math.round(paidCents/100):0;
  const referred=ambassador?Math.round(Math.max(0,contributionCents)/100):0;
  // Never emit any credits if the combined rewards would take the sale below 5%.
  return contributionCents-own-referred>=Math.ceil(paidCents*MINIMUM_MARGIN_RATE)?{personal:own,referral:referred}:{personal:0,referral:0};
}
export function qualifiesReferral(paidCents:number,contributionCents:number){
  return paidCents>=INVITE_MINIMUM_CENTS&&contributionCents>=Math.ceil(paidCents*MINIMUM_MARGIN_RATE);
}
export function walletDiscount(request:unknown,available:unknown,subtotalCents:number,hasCoupon:boolean){
  if(request===undefined||request===null||request===0)return 0;
  if(!Number.isSafeInteger(request)||Number(request)<0||Number(request)>Math.max(0,safeCents(available))||Number(request)>subtotalCents||hasCoupon)throw new Error('AllCoins indisponíveis ou valor inválido. Não acumulam com cupões. Atualiza o carrinho.');
  return Number(request);
}
export function rewardProgress(p:WalletProfile,now=Date.now()){
  const tier=earnedTier(p,now),nextTier=ACHIEVEMENT_LEVELS[rank(tier)+1]??null;
  const target=nextTier==='Prata'?25000:nextTier==='Ouro'?60000:nextTier?CONTRIBUTION_TARGETS[nextTier as keyof typeof CONTRIBUTION_TARGETS]:0;
  const value=rank(tier)<2?safeCents(p.confirmedPaidCents):safeCents(p.contributionCents);
  const from=nextTier==='Ouro'?25000:nextTier==='Diamante'?CONTRIBUTION_TARGETS.Platina:nextTier==='Mestre'?CONTRIBUTION_TARGETS.Diamante:0;
  return {projectedTier:tier,nextTier,progress:target?Math.floor(progressBetween(value,from,target)/10)*10:100,confirmedOrders:safeCents(p.confirmedOrders)};
}
