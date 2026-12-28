import { loyaltyProfileRequest } from '../../../services/api';
import { useEffect,useState } from 'react';
import { Award } from 'lucide-react';
import type { AdminUser } from './adminTypes';
import { loadAnnualMedals,confirmAnnualMedal } from './adminMutations';
import { closedMedals,loyaltyYear } from '../../domain/loyaltyProfile';
import { ACHIEVEMENT_LEVELS, type AnnualAchievement, type AchievementLevel } from '../../domain/annualAchievements';
import { displayedTier } from '../../domain/loyaltyJourney';
import { AchievementBadge } from '../achievements/AchievementBadge';
export default function AnnualAchievementsAdmin({users,wallets}:{users:AdminUser[];wallets?:Record<string,{tier:string|null}>|null}) {
  const now=loyaltyYear();
  const [records,setRecords]=useState<Record<string,AnnualAchievement[]>>({});
  const [search,setSearch]=useState('');
  const [uid,setUid]=useState('');
  const [year,setYear]=useState(now);
  const [level,setLevel]=useState<AchievementLevel|''>('');
  const [loaded,setLoaded]=useState(false);
  const [canConfirm,setCanConfirm]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [bulkProgress,setBulkProgress]=useState('');
  const customers=users.filter(user=>!user.isGuest&&!user.isMerged&&((user.totalSpent??0)>0||!!records[user.id]?.length));
  const selected=customers.find(user=>user.id===uid);
  const existing=records[uid]?.find(medal=>medal.year===year);
  const currentLevel=displayedTier(selected?.tier,wallets?.[uid]?.tier);
  const provisional=selected&&year===now&&!existing?{year,level:ACHIEVEMENT_LEVELS[Math.min(year===2026?2:5,ACHIEVEMENT_LEVELS.indexOf(currentLevel))]}:null;
  const closed=year<now;
  useEffect(()=>{let active=true;loadAnnualMedals().then(data=>{if(active){setRecords(Object.fromEntries(Object.entries((data.medals??{}) as Record<string,unknown>).map(([id,medals])=>[id,closedMedals(medals)])));setCanConfirm(data.canConfirmMedals===true);setLoaded(true);}}).catch(()=>{if(active)setError('Não foi possível carregar o histórico de conquistas.');});return()=>{active=false;};},[]);
  const confirm=async()=>{
    if(!selected||!loaded||existing||!closed||!level||!canConfirm)return;
    if(!window.confirm('Confirma que '+(selected.name||selected.email)+' terminou '+year+' em '+level+'? A medalha fica definitiva e não modifica pontos nem escalões. Confere o histórico antes de continuar.'))return;
    setBusy(true);setError('');
    try{const data=await confirmAnnualMedal(uid,year,level);setRecords(previous=>({...previous,[uid]:closedMedals(data.medals)}));}
    catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível confirmar a medalha.');}finally{setBusy(false);}
  };
  const autoClose=async()=>{
    if(!closed||!canConfirm||busy||!loaded)return;
    const pending=customers.filter(u=>!records[u.id]?.some(m=>m.year===year)).map(u=>u.id);
    if(!pending.length)return;
    if(!window.confirm('Conferir as conquistas com histórico comprovado? Os casos incompletos ficam por validar manualmente.'))return;
    setBusy(true);setError('');setBulkProgress('');
    try{
      for(let i=0;i<pending.length;i+=3){
        const result=await loyaltyProfileRequest('auto_close_medals',{userIds:pending.slice(i,i+3)});
        setRecords(old=>({...old,...result.medals}));
        setBulkProgress('Contas conferidas: '+Math.min(i+3,pending.length)+'/'+pending.length);
      }
    }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível concluir a conferência. Podes retomar.');}
    finally{setBusy(false);}
  };
  return <section id="conquistas-anuais" className="admin-table-card p-5 space-y-3 scroll-mt-24">
    <h2 className="text-xl font-bold flex items-center gap-2"><Award size={22}/> Conquistas anuais</h2>
    <p className="text-sm opacity-80">Medalhas permanentes por ano, visíveis no perfil e nas avaliações conforme a preferência do cliente. Consulta a previsão do ano atual ou confirma o histórico de um ano terminado. Não há reinício dos escalões no novo ano.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <article className="rounded-xl border border-slate-400/30 p-3"><small>Clientes com compras</small><strong className="block text-xl">{customers.length}</strong></article>
      <article className="rounded-xl border border-slate-400/30 p-3"><small>Medalhas de {year} confirmadas</small><strong className="block text-xl">{customers.filter(u=>records[u.id]?.some(m=>m.year===year)).length}</strong></article>
      <article className="rounded-xl border border-slate-400/30 p-3"><small>{closed?'Por conferir':'Previsões do ano'}</small><strong className="block text-xl">{customers.filter(u=>!records[u.id]?.some(m=>m.year===year)).length}</strong></article>
    </div>
    {!closed?<p className="rounded-xl border border-amber-400/40 p-3 text-sm">O ano de {year} ainda não terminou. A confirmação definitiva inicia-se em 1 de janeiro de {year+1}. Até lá, podes consultar a previsão de cada cliente.</p>:!canConfirm&&loaded?<p className="rounded-xl border border-amber-400/40 p-3 text-sm">A confirmação definitiva está protegida no ambiente de teste; nenhuma medalha real será atribuída aqui.</p>:<p className="text-sm opacity-80">Confirma em lote as conquistas com histórico comprovado. Depois, confere manualmente os casos com dados incompletos.</p>}
    {closed&&canConfirm&&<button type="button" className="admin-secondary-button" disabled={busy||!loaded} onClick={()=>void autoClose()}>Conferir medalhas em lote</button>}
    {bulkProgress&&<p role="status" className="text-sm">{bulkProgress}</p>}
    <div className="flex flex-wrap gap-2 items-end">
      <label className="text-sm flex flex-col gap-1">Pesquisar cliente<input className="border rounded-lg p-2 bg-transparent" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Nome ou email"/></label>
      <label className="text-sm flex flex-col gap-1">Cliente<select className="border rounded-lg p-2 bg-transparent" value={uid} onChange={e=>{setUid(e.target.value);setLevel('');}}><option value="">Selecionar</option>{customers.filter(u=>u.id===uid||((u.name||'')+' '+(u.email||'')).toLowerCase().includes(search.toLowerCase())).map(u=><option key={u.id} value={u.id}>{u.name||u.email||u.id}</option>)}</select></label>
      <label className="text-sm flex flex-col gap-1">Ano<select className="border rounded-lg p-2 bg-transparent" value={year} onChange={e=>{setYear(Number(e.target.value));setLevel('');}}>{Array.from({length:Math.max(1,now-2026+1)},(_,i)=>2026+i).map(y=><option key={y}>{y}</option>)}</select></label>
      {closed&&!existing&&<label className="text-sm flex flex-col gap-1">Escalão confirmado<select className="border rounded-lg p-2 bg-transparent" value={level} onChange={e=>setLevel(e.target.value as AchievementLevel)}><option value="">Conferir histórico e escolher</option>{ACHIEVEMENT_LEVELS.slice(0,year===2026?3:6).map(t=><option key={t}>{t}</option>)}</select></label>}
      <button className="admin-secondary-button" disabled={!loaded||!selected||!!existing||busy||!closed||!level||!canConfirm} onClick={()=>void confirm()}>{existing?'Já confirmada':'Confirmar medalha'}</button>
    </div>
    {selected&&<div className="rounded-xl border border-slate-400/30 p-3 space-y-2"><p className="font-semibold">{selected.name||selected.email} · {year}</p>{existing?<AchievementBadge medal={existing} large/>:provisional?<AchievementBadge medal={provisional} large provisional/>:<p className="text-sm opacity-80">Sem conquista confirmada. Confere o histórico do cliente antes de escolher o escalão.</p>}</div>}
    {error&&<p role="alert" className="text-red-500">{error}</p>}
    <p className="text-sm">{Object.values(records).flat().length} medalhas confirmadas no histórico.</p>
  </section>;
}
