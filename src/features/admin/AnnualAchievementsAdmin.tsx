import { useEffect,useState } from 'react';
import { Award } from 'lucide-react';
import type { AdminUser } from './adminTypes';
import { loadAnnualMedals,confirmAnnualMedal } from './adminMutations';
import { closedMedals,loyaltyYear } from '../../domain/loyaltyProfile';
import { ACHIEVEMENT_LEVELS, type AnnualAchievement, type AchievementLevel } from '../../domain/annualAchievements';
import { AchievementBadges } from '../achievements/AchievementBadge';
export default function AnnualAchievementsAdmin({users}:{users:AdminUser[]}) {
  const now=loyaltyYear();
  const [records,setRecords]=useState<Record<string,AnnualAchievement[]>>({});
  const [search,setSearch]=useState('');
  const [uid,setUid]=useState('');
  const [year,setYear]=useState(2026);
  const [level,setLevel]=useState<AchievementLevel>('Bronze');
  const [loaded,setLoaded]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const customers=users.filter(user=>!user.isGuest&&!user.isMerged&&(user.totalSpent??0)>0);
  const selected=customers.find(user=>user.id===uid);
  const existing=records[uid]?.find(medal=>medal.year===year);
  useEffect(()=>{let active=true;loadAnnualMedals().then(data=>{if(active){setRecords(Object.fromEntries(Object.entries((data.medals??{}) as Record<string,unknown>).map(([id,medals])=>[id,closedMedals(medals)])));setLoaded(true);}}).catch(()=>{if(active)setError('Não foi possível carregar o histórico de conquistas.');});return()=>{active=false;};},[]);
  const confirm=async()=>{
    if(!selected||!loaded||existing||year>=now)return;
    if(!window.confirm('Confirma que '+(selected.name||selected.email)+' terminou '+year+' em '+level+'? A medalha fica definitiva e não modifica pontos nem escalões. Confere o histórico antes de continuar.'))return;
    setBusy(true);setError('');
    try{const data=await confirmAnnualMedal(uid,year,level);setRecords(previous=>({...previous,[uid]:closedMedals(data.medals)}));}
    catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível confirmar a medalha.');}finally{setBusy(false);}
  };
  return <section className="admin-table-card p-5 space-y-3">
    <h2 className="text-xl font-bold flex items-center gap-2"><Award size={22}/> Conquistas anuais</h2>
    <p className="text-sm opacity-80">Medalhas permanentes por ano, visíveis no perfil e nas avaliações conforme a preferência do cliente. Ao abrir esta área após o fecho do ano, as conquistas com histórico comprovado são registadas automaticamente. Os casos com dados antigos incompletos exigem conferência manual.</p>
    {now<=2026?<p className="rounded-xl border border-amber-400/40 p-3 text-sm">2026 ainda não terminou. As medalhas definitivas só podem ser confirmadas a partir de 1 de janeiro de 2027.</p>:<div className="flex flex-wrap gap-2 items-end">
      <label className="text-sm flex flex-col gap-1">Pesquisar cliente<input className="border rounded-lg p-2 bg-transparent" value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <label className="text-sm flex flex-col gap-1">Cliente<select className="border rounded-lg p-2 bg-transparent" value={uid} onChange={e=>setUid(e.target.value)}><option value="">Selecionar</option>{customers.filter(u=>u.id===uid||((u.name||'')+' '+(u.email||'')).toLowerCase().includes(search.toLowerCase())).map(u=><option key={u.id} value={u.id}>{u.name||u.email||u.id}</option>)}</select></label>
      <label className="text-sm flex flex-col gap-1">Ano<select className="border rounded-lg p-2 bg-transparent" value={year} onChange={e=>{setYear(Number(e.target.value));setLevel('Bronze');}}>{Array.from({length:Math.max(0,now-2026)},(_,i)=>2026+i).map(y=><option key={y}>{y}</option>)}</select></label>
      <label className="text-sm flex flex-col gap-1">Escalão confirmado<select className="border rounded-lg p-2 bg-transparent" value={level} onChange={e=>setLevel(e.target.value as AchievementLevel)}>{ACHIEVEMENT_LEVELS.slice(0,year===2026?3:6).map(t=><option key={t}>{t}</option>)}</select></label>
      <button className="admin-secondary-button" disabled={!loaded||!selected||!!existing||busy} onClick={()=>void confirm()}>{existing?'Já confirmada':'Confirmar medalha'}</button>
    </div>}
    {selected&&<AchievementBadges medals={records[uid]??[]}/>}
    {error&&<p role="alert" className="text-red-500">{error}</p>}
    <p className="text-sm">{Object.values(records).flat().length} medalhas confirmadas.</p>
  </section>;
}
