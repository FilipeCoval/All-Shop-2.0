import { useEffect, useState } from 'react';
import { Award, Lock, Sparkles } from 'lucide-react';
import { ACHIEVEMENT_LEVELS, type AchievementLevel } from '../src/domain/annualAchievements';
import { loadMyLoyaltyProgress } from '../services/api';

type Progress = { projectedTier: AchievementLevel; nextTier: AchievementLevel | null; progress: number; confirmedOrders: number };
const colors = ['text-amber-700 dark:text-amber-400', 'text-slate-500 dark:text-slate-300', 'text-yellow-600 dark:text-yellow-400', 'text-cyan-600 dark:text-cyan-400', 'text-blue-600 dark:text-blue-400', 'text-purple-600 dark:text-purple-400'];

/** Read-only transition: keep existing spendable points intact. New wallet and
 * referral entitlements must not be presented as active before checkout integration. */
export default function LoyaltyNextLevels({ uid }: { uid?: string }) {
  const [result, setResult] = useState<{ uid: string; progress: Progress } | null>(null);
  const [failedUid, setFailedUid] = useState('');
  useEffect(() => {
    setResult(null); setFailedUid('');
    if (!uid) return;
    let active = true;
    loadMyLoyaltyProgress().then(data => {
      if (active && data.progress && ACHIEVEMENT_LEVELS.includes(data.progress.projectedTier)) setResult({ uid, progress: data.progress });
    }).catch(() => { if (active) setFailedUid(uid); });
    return () => { active = false; };
  }, [uid]);
  const progress = result?.uid === uid ? result?.progress : undefined;
  return <section className="w-full max-w-5xl mx-auto mb-16 rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0f172a] p-5 md:p-8">
    <div className="flex gap-3 items-center mb-4"><Sparkles className="text-primary" size={25}/><h2 className="text-xl md:text-2xl font-black text-gray-900 dark:text-white">Um novo nível está a chegar</h2></div>
    <p className="text-sm text-slate-600 dark:text-slate-400 mb-5">Estamos a preparar três novos níveis, AllCoins e o programa de embaixadores. Entretanto, os seus pontos e vantagens atuais continuam disponíveis.</p>
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      {ACHIEVEMENT_LEVELS.map((level, index) => <div key={level} className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-center"><Award className={`mx-auto mb-2 ${colors[index]}`} size={30}/><div className="font-bold text-slate-900 dark:text-white">{level}</div>{index >= 3 && <span className="flex items-center justify-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mt-1"><Lock size={11}/> Brevemente</span>}</div>)}
    </div>
    {uid && progress && <div className="mt-5 rounded-xl bg-slate-50 dark:bg-slate-800 p-4 text-sm text-slate-700 dark:text-slate-200"><strong>Progressão prevista: {progress.projectedTier}</strong><p className="mt-1">{progress.confirmedOrders} {progress.confirmedOrders === 1 ? 'compra conferida' : 'compras conferidas'} para o novo programa. A conferência do histórico continua.</p>{progress.nextTier && progress.confirmedOrders > 0 && <><div className="mt-3 flex justify-between"><span>Aproximação ao nível {progress.nextTier}</span><span>{progress.progress}%</span></div><div className="h-2 bg-slate-200 dark:bg-slate-700 rounded-full mt-2 overflow-hidden"><div className="h-full rounded-full bg-primary" style={{ width: `${progress.progress}%` }} /></div></>}</div>}
    {uid && failedUid === uid && <p className="mt-3 text-sm text-slate-500">Não foi possível consultar a progressão neste momento. O programa atual não foi afetado.</p>}
  </section>;
}
