import { Award, Crown, Gem, Medal, Trophy } from 'lucide-react';
import type { AnnualAchievement, AchievementLevel } from '../../domain/annualAchievements';
import './achievements.css';
const icons:Record<AchievementLevel,typeof Medal>={Bronze:Medal,Prata:Medal,Ouro:Trophy,Platina:Award,Diamante:Gem,Mestre:Crown};
const medalColors:Record<AchievementLevel,string>={Bronze:'#ad6a39',Prata:'#6b7b91',Ouro:'#b48618',Platina:'#527c94',Diamante:'#087db4',Mestre:'#8651be'};
export function AchievementBadge({medal,large=false,provisional=false}:{medal:AnnualAchievement;large?:boolean;provisional?:boolean}){
  const Icon=icons[medal.level];
  const label=medal.level+' '+medal.year+(provisional?' — previsão, por confirmar':'');
  return <span className={'achievement-badge'+(large?' achievement-badge-large':'')+(provisional?' achievement-provisional':'')} style={{'--medal':medalColors[medal.level]} as React.CSSProperties} aria-label={label} title={label}>
    <span className="achievement-icon"><Icon size={large?28:15} strokeWidth={2}/></span><span className="achievement-label"><strong>{medal.level}</strong> <span>{medal.year}</span>{large&&provisional&&<small>Por confirmar</small>}</span>
  </span>;
}
export function AchievementBadges({medals}:{medals:AnnualAchievement[]}){
  return <span className="achievement-inline">{medals.map(m=><AchievementBadge key={m.year} medal={m}/>)}</span>;
}
