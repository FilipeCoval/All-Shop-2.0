import { useState } from 'react';
import { Star, X } from 'lucide-react';
import type { Order } from '../types';
import { submitStoreReview } from '../services/api';

export default function StoreReviewModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const [scores, setScores] = useState({ overall: 0, response: 0, shipping: 0 });
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setBusy(true);
    try { await submitStoreReview({ orderId: order.id, ...scores, comment }); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível guardar a avaliação.'); }
    finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 p-4" role="dialog" aria-modal="true" aria-label="Avaliar a loja">
    <form onSubmit={submit} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 sm:p-7">
      <header className="mb-5 flex items-start justify-between gap-4"><div><h2 className="text-xl font-bold text-slate-900 dark:text-white">Como foi comprar na All-Shop?</h2><p className="mt-1 text-sm text-slate-500">Encomenda #{order.id.replace(/^#/, '')} · avaliação da loja, separada dos produtos</p></div><button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X /></button></header>
      <div className="space-y-4">{([['overall', 'Experiência geral'], ['response', 'Atendimento e tempo de resposta'], ['shipping', 'Preparação e tempo de envio']] as const).map(([key, label]) => <div key={key}><p className="mb-1 text-sm font-semibold text-slate-800 dark:text-white">{label}</p><div className="flex gap-1" role="group" aria-label={label}>{[1, 2, 3, 4, 5].map((score) => <button key={score} type="button" onClick={() => setScores((current) => ({ ...current, [key]: score }))} aria-label={`${score} de 5`} aria-pressed={scores[key] === score} className="rounded-lg p-1 text-amber-500 hover:bg-amber-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500"><Star size={30} fill={score <= scores[key] ? 'currentColor' : 'none'} /></button>)}</div></div>)}</div>
      <label className="mt-5 block text-sm font-semibold text-slate-800 dark:text-white">Comentário (opcional)<textarea maxLength={1200} rows={4} value={comment} onChange={(event) => setComment(event.target.value)} placeholder="O que correu bem? O que podemos melhorar?" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white" /></label>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={onClose} className="rounded-lg border px-4 py-2 dark:border-slate-600 dark:text-white">Cancelar</button><button type="submit" disabled={busy || Object.values(scores).some((value) => !value)} className="rounded-lg bg-orange-600 px-5 py-2 font-bold text-white disabled:opacity-50">{busy ? 'A publicar…' : 'Publicar avaliação da loja'}</button></div>
    </form>
  </div>;
}
