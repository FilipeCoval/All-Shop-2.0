import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { journeyProgress, displayedTier, progressBetween } from '../src/domain/loyaltyJourney';
import { ACHIEVEMENT_LEVELS } from '../src/domain/annualAchievements';
import { earnedTier, rewardProgress } from '../src/domain/loyaltyRewards';

for (const [index,tier] of ACHIEVEMENT_LEVELS.entries()) {
  const result=journeyProgress(tier,0);
  assert.equal(result.overall,index*20, tier+' must keep all previous milestones');
  assert.equal(result.nextTier,ACHIEVEMENT_LEVELS[index+1]??null);
  if(index<5) assert.equal(journeyProgress(tier,50).overall,index*20+10);
}
assert.equal(displayedTier('Ouro',null),'Ouro');
assert.equal(displayedTier('Ouro','Prata'),'Ouro');
assert.equal(displayedTier('Prata','Diamante'),'Diamante');
assert.equal(displayedTier('Mestre',null),'Ouro','Unverified upper rank is not an entitlement');
assert.equal(Math.floor(progressBetween(425,250,600)),50);
const p={legacyTier:'Ouro' as const,contributionCents:60000};
for(const year of [2027,2028,2029]) {
  const now=Date.parse(year+'-01-01T00:00:00Z');
  assert.equal(earnedTier(p,now),'Diamante');
  assert.equal(rewardProgress(p,now).progress,0);
}
assert.equal(rewardProgress({legacyTier:'Ouro',contributionCents:45000}).progress,50);
assert.equal(rewardProgress({legacyTier:'Ouro',contributionCents:80000}).progress,50);
const dashboard=readFileSync('src/features/admin/AdminDashboard.tsx','utf8');
assert(dashboard.includes("tab === 'preorders' && <div")&&dashboard.includes('<ProductRequestsSection requests={data.requests}'));
assert(!dashboard.includes('tickets={data.tickets} requests={data.requests}'));
assert(dashboard.includes("onRequest={(request) => { setTab('preorders')"));
const medals=readFileSync('src/features/achievements/LiveAchievementCollection.tsx','utf8');
assert(medals.includes('provisional&&<AchievementBadge medal={provisional} provisional/>'));
const admin=readFileSync('src/features/admin/AnnualAchievementsAdmin.tsx','utf8');
assert(admin.includes('!closed||!level||!canConfirm'));
console.log('All six milestones, year continuity, review medal preview, and product request routing: OK.');
