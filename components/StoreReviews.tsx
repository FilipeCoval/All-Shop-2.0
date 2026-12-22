import { lazy, Suspense, useEffect, useState } from 'react';
import { Star } from 'lucide-react';

const PreviewAchievements=import.meta.env.VITE_LOYALTY_PREVIEW==='true'
  ?lazy(()=>import('../src/features/loyalty-preview/AnnualAchievementsPreview').then(m=>({default:m.ReviewAchievementsPreview})))
  :null;
type StoreReview = { name: string; overall: number; response: number; shipping: number; comment: string; date: string };
const mean = (reviews: StoreReview[], key: 'overall' | 'response' | 'shipping') => reviews.length
  ? (reviews.reduce((sum, review) => sum + Number(review[key] || 0), 0) / reviews.length).toFixed(1)
  : '—';

export default function StoreReviews() {
  const [reviews, setReviews] = useState<StoreReview[]>([]);
  useEffect(() => {
    let active = true;
    void fetch('/api/update-order?resource=store_reviews').then((response) => response.ok ? response.json() : null).then((body) => {
      if (active && Array.isArray(body?.reviews)) setReviews(body.reviews);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  if (!reviews.length) return PreviewAchievements?<div className="container mx-auto px-4 py-6"><Suspense fallback={null}><PreviewAchievements/></Suspense></div>:null;
  return <section className="bg-slate-50 py-12 dark:bg-slate-950" aria-label="Avaliações da loja"><div className="container mx-auto px-4">
    <div className="mb-7 text-center"><h2 className="text-2xl font-extrabold text-slate-900 dark:text-white">Avaliações da loja</h2><p className="mt-1 text-slate-600 dark:text-slate-300">Opiniões de clientes com encomendas entregues, separadas das avaliações dos produtos.</p></div>
    <div className="mx-auto mb-7 grid max-w-3xl grid-cols-3 gap-3 text-center">{([['overall', 'Experiência geral'], ['response', 'Atendimento'], ['shipping', 'Envio']] as const).map(([key, label]) => <div key={key} className="rounded-xl bg-white p-3 shadow-sm dark:bg-slate-800"><strong className="block text-xl text-orange-600">{mean(reviews, key)} / 5</strong><span className="text-xs text-slate-600 dark:text-slate-300">{label}</span></div>)}</div>
    <div className="mx-auto grid max-w-6xl gap-4 md:grid-cols-3">{reviews.slice(0, 3).map((review, index) => <article key={`${review.date}-${index}`} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800"><div className="mb-2 flex text-amber-500" aria-label={`${review.overall} de 5 estrelas`}>{[1, 2, 3, 4, 5].map((score) => <Star key={score} size={16} fill={score <= review.overall ? 'currentColor' : 'none'} />)}</div><p className="mb-3 text-sm text-slate-700 dark:text-slate-200">{review.comment || 'Avaliação sem comentário escrito.'}</p><small className="font-semibold text-slate-500 dark:text-slate-400">{review.name} · compra verificada</small></article>)}</div>
    {PreviewAchievements&&<div className="mx-auto mt-5 max-w-3xl"><Suspense fallback={null}><PreviewAchievements/></Suspense></div>}
    <p className="mt-4 text-center text-xs text-slate-500">{reviews.length} avaliação{reviews.length === 1 ? '' : 'ões'} recente{reviews.length === 1 ? '' : 's'} da loja</p>
  </div></section>;
}
