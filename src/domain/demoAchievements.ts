/** Simulation only: no writes to the real customer/review collections. */
import {accountFor,type LoyaltyDemo} from './loyaltyPreview';
import {appendAnnualAchievement,normalizeAchievements,type AnnualAchievement} from './annualAchievements';

export function demoAchievementYear(demo:LoyaltyDemo):number{
  const year=demo.achievementYear;
  return typeof year==='number'&&Number.isInteger(year)&&year>=2027&&year<=2100?year:2027;
}
export function demoAchievementHistory(demo:LoyaltyDemo,id:string):AnnualAchievement[]{
  const customer=demo.customers.find(c=>c.id===id);
  if(!customer)return [];
  // Only fictional existing customers have a seeded 2026 close. Legacy ranks
  // are intentionally used, not Platinum/Diamond/Master from the 2027 proposal.
  const seeded:AnnualAchievement[]=customer.initialSpend>0?[{year:2026,level:customer.oldTier}]:[];
  const closed=normalizeAchievements(demo.annualAchievements?.[id]).filter(m=>m.year<demoAchievementYear(demo));
  return normalizeAchievements([...seeded,...closed]);
}
export function demoAchievementProjection(demo:LoyaltyDemo,id:string):AnnualAchievement|null{
  const account=accountFor(demo,id);
  return account.spend>0?{year:demoAchievementYear(demo),level:account.level}:null;
}
export function demoAchievementsPublic(demo:LoyaltyDemo,id:string):boolean{
  // Existing sample profiles are opted in purely to demonstrate the visual.
  return demo.achievementVisibility?.[id]??Boolean(demo.customers.find(c=>c.id===id&&c.initialSpend>0));
}
export function setDemoAchievementsPublic(demo:LoyaltyDemo,id:string,visible:boolean):LoyaltyDemo{
  if(!demo.customers.some(c=>c.id===id))throw new Error('Cliente de teste não encontrado.');
  return {...demo,achievementVisibility:{...demo.achievementVisibility,[id]:visible}};
}
export function closeDemoAchievementYear(demo:LoyaltyDemo):LoyaltyDemo{
  const year=demoAchievementYear(demo);
  if(year>=2100)throw new Error('Limite da simulação atingido.');
  const annualAchievements:Record<string,AnnualAchievement[]>={};
  for(const customer of demo.customers){
    const history=demoAchievementHistory(demo,customer.id),projection=demoAchievementProjection(demo,customer.id);
    annualAchievements[customer.id]=projection?appendAnnualAchievement(history,year,projection.level):history;
  }
  return {...demo,annualAchievements,achievementYear:year+1};
}
