/** A medal is the confirmed level at the close of one calendar year.
 * The record is append-only; do not infer historical medals from today's level. */
export const ACHIEVEMENT_LEVELS=['Bronze','Prata','Ouro','Platina','Diamante','Mestre'] as const;
export type AchievementLevel=typeof ACHIEVEMENT_LEVELS[number];
export type AnnualAchievement={year:number;level:AchievementLevel};
export function achievementLevel(value:unknown):AchievementLevel|null{
  return ACHIEVEMENT_LEVELS.find(level=>typeof value==='string'&&level.toLowerCase()===value.trim().toLowerCase())??null;
}
export function normalizeAchievements(value:unknown):AnnualAchievement[]{
  if(!Array.isArray(value))return [];
  const years=new Map<number,AnnualAchievement>();
  for(const entry of value){
    const level=achievementLevel(entry?.level),year=entry?.year;
    if(level&&Number.isInteger(year)&&year>=2026&&year<=2100&&(year!==2026||ACHIEVEMENT_LEVELS.indexOf(level)<=2)&&!years.has(year))years.set(year,{year,level});
  }
  return [...years.values()].sort((a,b)=>a.year-b.year);
}
export function appendAnnualAchievement(history:unknown,year:number,level:unknown):AnnualAchievement[]{
  const previous=normalizeAchievements(history),validLevel=achievementLevel(level);
  if(!validLevel||!Number.isInteger(year)||year<2026||year>2100||(year===2026&&ACHIEVEMENT_LEVELS.indexOf(validLevel)>2))throw new Error('Conquista inválida.');
  if(previous.some(medal=>medal.year===year))return previous;
  return normalizeAchievements([...previous,{year,level:validLevel}]);
}
