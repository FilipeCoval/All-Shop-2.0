import { normalizeAchievements, type AnnualAchievement } from './annualAchievements.js';
export const loyaltyYear = (now = Date.now()) => Number(new Intl.DateTimeFormat('en', { year: 'numeric', timeZone: 'Europe/Lisbon' }).format(now));
export const closedMedals = (value: unknown, now = Date.now()): AnnualAchievement[] =>
  normalizeAchievements(value).filter(medal => medal.year < loyaltyYear(now));
export const LOYALTY_PROFILE_COLLECTION = 'loyalty_customer_profile_v1';
export type LoyaltyProfile = { medals: AnnualAchievement[]; showAchievements: boolean };
export function publicMedals(data: Record<string, unknown> | undefined, now = Date.now()) {
  return data?.showAchievements === false ? [] : closedMedals(data?.medals, now);
}
