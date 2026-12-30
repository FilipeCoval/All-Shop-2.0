import { ACHIEVEMENT_LEVELS, achievementLevel, type AchievementLevel } from './annualAchievements.js';
import { closedMedals } from './loyaltyProfile.js';
import { LOYALTY_2027_START } from './liveLoyalty.js';
export type LoyaltyCampaign = {
  title: string; minLevel: AchievementLevel; exactLevel: boolean; startsAt: string; endsAt: string;
  earlyDays: number; perCustomerLimit: number; excludeFilaments: boolean; pointsCost?: number; category?: string;
};
export function normalizeLoyaltyCampaign(value: unknown): LoyaltyCampaign | null {
  if(value===null||value===undefined)return null;
  if(typeof value!=='object')throw new Error('Campanha inválida.');
  const raw=value as Record<string,unknown>, minLevel=achievementLevel(raw.minLevel);
  const title=typeof raw.title==='string'?raw.title.trim().slice(0,100):'';
  const start=Date.parse(String(raw.startsAt||'')),end=Date.parse(String(raw.endsAt||''));
  const earlyDays=Number(raw.earlyDays),perCustomerLimit=Number(raw.perCustomerLimit),pointsCost=Number(raw.pointsCost||0);
  if(!minLevel||!title||!Number.isFinite(start)||!Number.isFinite(end)||start<LOYALTY_2027_START||end<=start||!Number.isInteger(earlyDays)||earlyDays<0||earlyDays>30||!Number.isInteger(perCustomerLimit)||perCustomerLimit<1||perCustomerLimit>100||!Number.isSafeInteger(pointsCost)||pointsCost<0||pointsCost>100000)throw new Error('Configura os requisitos, datas e limite por cliente. O programa começa em 01/01/2027.');
  return {title,minLevel,exactLevel:raw.exactLevel===true,startsAt:new Date(start).toISOString(),endsAt:new Date(end).toISOString(),earlyDays,perCustomerLimit,pointsCost,...(typeof raw.category==='string'&&raw.category.trim()?{category:raw.category.trim().slice(0,100)}:{}),excludeFilaments:raw.excludeFilaments!==false};
}
export function verifiedCampaignTier(profile: Record<string,any>|undefined, currentTier: unknown, now=Date.now()): AchievementLevel {
  const active=achievementLevel(profile?.activeTier);
  if(active&&profile?.activeTierConfirmed===true)return active;
  const legacy=closedMedals(profile?.medals,now).find(m=>m.year===2026)?.level;
  const current=achievementLevel(currentTier);
  if(legacy&&current)return ACHIEVEMENT_LEVELS[Math.min(ACHIEVEMENT_LEVELS.indexOf(legacy),ACHIEVEMENT_LEVELS.indexOf(current))];
  return 'Bronze';
}
export function campaignAccess(campaign:LoyaltyCampaign,level:AchievementLevel,used:number,now=Date.now()): 'available'|'early'|null {
  const rank=ACHIEVEMENT_LEVELS.indexOf(level), min=ACHIEVEMENT_LEVELS.indexOf(campaign.minLevel);
  if(now<LOYALTY_2027_START||now>=Date.parse(campaign.endsAt)||used>=campaign.perCustomerLimit||rank<min||(campaign.exactLevel&&rank!==min))return null;
  const start=Date.parse(campaign.startsAt);
  if(now>=start)return 'available';
  return rank>=2&&now>=start-campaign.earlyDays*86400000?'early':null;
}
export const excludedCampaignProduct=(campaign:LoyaltyCampaign,product:{name?:unknown;category?:unknown})=>(campaign.excludeFilaments&&/filament/i.test(String(product.name||'')+' '+String(product.category||'')))||!!(campaign.category&&String(product.category||'').trim().toLowerCase()!==campaign.category.toLowerCase());
