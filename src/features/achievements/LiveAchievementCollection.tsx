import { useEffect, useState } from 'react';
import { Award, Loader2 } from 'lucide-react';
import type { User } from '../../../types';
import { loyaltyProfileRequest } from '../../../services/api';
import { achievementLevel, type AnnualAchievement } from '../../domain/annualAchievements';
import { closedMedals, loyaltyYear, type LoyaltyProfile } from '../../domain/loyaltyProfile';
import { AchievementBadge, AchievementBadges } from './AchievementBadge';
export function useAchievementProfile(uid?: string) {
  const [record, setRecord] = useState<{uid: string; profile: LoyaltyProfile} | null>(null);
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    setRecord(null); setError('');
    if (uid) void loyaltyProfileRequest('my_profile').then(data => {
      if(active) setRecord({uid,profile:{medals:closedMedals(data.profile.medals),showAchievements:data.profile.showAchievements!==false}});
    }).catch(() => { if(active) setError('Não foi possível carregar as conquistas.'); });
    return () => {active=false;};
  },[uid]);
  const profile = record?.uid === uid ? record?.profile : undefined;
  async function setVisibility(showAchievements: boolean) {
    if (!uid || saving) return;
    setSaving(true); setError('');
    try {
      const data = await loyaltyProfileRequest('set_visibility', {showAchievements});
      setRecord({uid,profile:{medals:closedMedals(data.profile.medals),showAchievements:data.profile.showAchievements!==false}});
    } catch {setError('Não foi possível guardar a preferência. Tenta novamente.');}
    finally {setSaving(false);}
  }
  return {profile,error,saving,setVisibility};
}
type State = ReturnType<typeof useAchievementProfile>;
export function AchievementCollection({ user, state }: { user: User; state: State }) {
  const {profile, error, saving, setVisibility} = state;
  const year = loyaltyYear(), level = achievementLevel(user.tier);
  const provisional: AnnualAchievement | null = level && (user.totalSpent ?? 0)>0 && !profile?.medals.some(medal=>medal.year===year) ? {year,level:year===2026&&['Platina','Diamante','Mestre'].includes(level)?'Ouro':level} : null;
  const nameParts = (user.name || 'Cliente').trim().split(/\s+/);
  const name = nameParts.length>1 ? nameParts[0]+' '+nameParts.at(-1)?.[0]+'.':nameParts[0];
  return <section className="lp-card achievement-collection" aria-label="As minhas conquistas">
    <div className="achievement-heading"><Award size={25}/><div><h2>As minhas conquistas</h2><p className="achievement-muted">Uma medalha por ano. Os teus escalões de anos anteriores ficam guardados.</p></div></div>
    <div className="achievement-medals">
      {profile?.medals.map(medal=><AchievementBadge key={medal.year} medal={medal} large/>)}
      {provisional&&<AchievementBadge medal={provisional} large provisional/>}
      {profile&&!profile.medals.length&&!provisional&&<p className="achievement-muted">Faz a tua primeira compra para começares a coleção.</p>}
      {!profile&&!error&&<Loader2 size={20} className="animate-spin" aria-label="A carregar conquistas"/>}
    </div>
    <p className="achievement-muted">A medalha do ano atual é uma previsão. As conquistas definitivas são guardadas após o fecho e a conferência do ano.</p>
    <label className="achievement-visibility"><span><strong>Mostrar conquistas nas avaliações</strong><span className="achievement-muted">Apenas as medalhas anuais confirmadas aparecem junto ao teu nome.</span></span><input type="checkbox" disabled={!profile||saving} checked={profile?.showAchievements??true} onChange={event=>void setVisibility(event.target.checked)}/></label>
    {error&&<p className="lp-error" role="alert">{error}</p>}
    <div className="achievement-review"><span className="achievement-review-example">Pré-visualização do teu nome nas avaliações</span><div className="achievement-review-header"><span className="achievement-review-avatar">{name.charAt(0)}</span><strong className="achievement-review-name">{name}</strong>{profile?.showAchievements&&<><AchievementBadges medals={profile.medals}/>{provisional&&<AchievementBadge medal={provisional} provisional/>}</>}</div><p>{profile?.showAchievements===false?'Atualmente as tuas conquistas estão ocultas nas avaliações.':provisional?'Pré-visualização com a previsão do ano atual. Esta medalha só aparece nas avaliações públicas depois de confirmada.':profile?.medals.length?'As conquistas confirmadas aparecem ao lado do teu nome.':'Ainda não tens medalhas anuais confirmadas.'}</p></div>
  </section>;
}
export default function LiveAchievementCollection({user}:{user:User}) {
  const state=useAchievementProfile(user.uid);
  return <div className="lp-app lp-store lp-compact"><AchievementCollection user={user} state={state}/></div>;
}
