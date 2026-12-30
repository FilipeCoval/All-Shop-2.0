import { useEffect, useState } from 'react';
import { izigoOperation } from './adminMutations';
import { IzigoShippingPanel } from './IzigoShippingPanel';

export function IzigoPreviewValidation({ email, onLogout }: { email: string; onLogout: () => Promise<void> }) {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [orderId, setOrderId] = useState(() => {
    try { return sessionStorage.getItem('izigo-preview-order') || ''; } catch { return ''; }
  });
  useEffect(() => {
    let active = true;
    izigoOperation('', 'preview_status').then(() => { if (active) setReady(true); }).catch((cause) => { if (active) setError(cause.message); });
    return () => { active = false; };
  }, []);
  const prepare = async () => {
    setBusy(true); setError('');
    try {
      const result = await izigoOperation('', 'preview_start');
      const id = String(result.orderId);
      try { sessionStorage.setItem('izigo-preview-order', id); } catch { /* The current session can continue. */ }
      setOrderId(id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível preparar os dados de teste.'); }
    finally { setBusy(false); }
  };
  return <main className="admin-detail-body" style={{ maxWidth: 680, margin: '0 auto', padding: 24 }}>
    <p className="eyebrow">Preview Vercel · IziGO</p><h1>Validação de envio simulado</h1>
    <p>Sessão administrativa: {email}</p>
    <p>Este fluxo usa um destinatário fictício e dados de validação separados das encomendas da loja.</p>
    {ready && <p role="status">Servidor verificado: Firebase ligado · IziGO em modo de testes · Sem faturação</p>}
    {error && <p role="alert" className="admin-error">{error}</p>}
    {!orderId && <button className="save-button" disabled={!ready || busy} onClick={() => void prepare()}>{busy ? 'A preparar…' : 'Preparar dados fictícios'}</button>}
    {orderId && ready && <><p>Dados de validação: {orderId}</p><IzigoShippingPanel key={orderId} order={{ id: orderId, status: 'Pago', shippingInfo: { deliveryMethod: 'Shipping' } }} estimatedWeight={2.5} /></>}
    <p><a href="/admin">Voltar à administração</a></p>
    <button className="save-button secondary" onClick={() => void onLogout()}>Terminar sessão</button>
  </main>;
}
