import { useState } from 'react';
import { Star, Trash2 } from 'lucide-react';
import type { AdminSnapshot } from './adminTypes';
import { deleteStoreReview } from './adminMutations';

export function StoreReviewsSection({ reviews, onChanged }: { reviews: AdminSnapshot['storeReviews']; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const remove = async (reviewId: string) => {
    if (!window.confirm('Remover esta avaliação da loja? Esta ação fica registada no histórico.')) return;
    setBusy(reviewId); setError('');
    try { await deleteStoreReview(reviewId); await onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível remover a avaliação.'); }
    finally { setBusy(''); }
  };
  return <section className="admin-table-card"><div className="table-heading"><div><h2>Avaliações da loja</h2><p>Compras entregues · experiência, atendimento e envio. As avaliações dos produtos continuam na ficha de cada artigo.</p></div><b>{reviews.length} avaliações</b></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {reviews.length ? <div className="table-scroll"><table><thead><tr><th>Cliente / encomenda</th><th>Experiência</th><th>Atendimento</th><th>Envio</th><th>Comentário</th><th>Data</th><th></th></tr></thead><tbody>{reviews.map((review) => <tr key={review.id}><td><strong>{review.name || 'Cliente'}</strong><small>#{review.orderId}</small></td><td><Star size={15} /> {review.overall}/5</td><td>{review.response}/5</td><td>{review.shipping}/5</td><td style={{ whiteSpace: 'normal', minWidth: 240 }}>{review.comment || '—'}</td><td>{review.date ? new Date(review.date).toLocaleDateString('pt-PT') : '—'}</td><td><button className="table-action" type="button" disabled={busy === review.id} onClick={() => void remove(review.id)}><Trash2 size={14} /> Remover</button></td></tr>)}</tbody></table></div> : <p style={{ padding: 24 }}>Ainda não há avaliações da loja.</p>}
  </section>;
}
