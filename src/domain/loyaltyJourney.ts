import { ACHIEVEMENT_LEVELS, achievementLevel, type AchievementLevel } from './annualAchievements.js';

const clamp = (value: number) => Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;

/** The public journey has six milestones and five intervals. The active
 * milestone is always filled, even before a new purchase or calendar year. */
export function journeyProgress(level: AchievementLevel, nextProgress: number) {
  const index = Math.max(0, ACHIEVEMENT_LEVELS.indexOf(level));
  const nextTier = ACHIEVEMENT_LEVELS[index + 1] ?? null;
  const step = nextTier ? clamp(nextProgress) : 100;
  return { index, nextTier, nextProgress: Math.floor(step), overall: Math.floor((index + (nextTier ? step / 100 : 0)) / (ACHIEVEMENT_LEVELS.length - 1) * 100) };
}

/** For the existing spending thresholds, measure the portion since the
 * previous milestone, not the full lifetime spend for the preceding tiers. */
export function progressBetween(value: number, from: number, target: number) {
  return target > from ? clamp((value - from) / (target - from) * 100) : 0;
}

/** Never replace the account's old Bronze/Prata/Ouro rank with a lower wallet
 * value. Upper ranks come from the server-verified private wallet only. */
export function displayedTier(accountTier: unknown, walletTier: unknown): AchievementLevel {
  const base = Math.min(2, Math.max(0, ACHIEVEMENT_LEVELS.indexOf(achievementLevel(accountTier) ?? 'Bronze')));
  const confirmed = Math.max(0, ACHIEVEMENT_LEVELS.indexOf(achievementLevel(walletTier) ?? 'Bronze'));
  return ACHIEVEMENT_LEVELS[Math.max(base, confirmed)];
}
