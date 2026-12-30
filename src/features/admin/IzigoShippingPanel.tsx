import { useEffect, useState } from 'react';
import { izigoOperation, adminMutationsAvailable } from './adminMutations';
import type { AdminOrder } from './adminTypes';
import { IZIGO_SIMULATOR_URL, IZIGO_PRICE_NOTICE, type IzigoJob, type IzigoPayload, type IzigoRecipient } from '../../domain/izigoShipping';
import '../../styles/izigoShipping.css';

export function IzigoRecipientCard({ recipient }: { recipient: IzigoRecipient }) {
  return <div className="izigo-recipient"><strong>Destinatário a confirmar</strong><dl>
    <dt>Nome</dt><dd>{recipient.nome || '—'}</dd><dt>Morada</dt><dd>{recipient.morada || '—'}</dd>
    <dt>Código postal e localidade</dt><dd>{recipient.codigo_postal} {recipient.localidade}</dd>
    <dt>Telefone</dt><dd>{recipient.telefone || '—'}</dd><dt>E-mail no pedido</dt><dd>{recipient.email || 'Não incluído'}</dd>
  </dl></div>;
}
export function IzigoShippingPanel({ order, estimatedWeight, onChanged }: { order: AdminOrder; estimatedWeight: number; onChanged?: () => Promise<void> }) {
  const [job, setJob] = useState<IzigoJob | null>(null);
  const [customer, setCustomer] = useState(order.shippingInfo);
  const [review, setReview] = useState<{ payload: IzigoPayload; confirmation: string } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [mode, setMode] = useState('test');
  const [carrier, setCarrier] = useState('CTT');
  const [weight, setWeight] = useState(estimatedWeight > 0 ? String(estimatedWeight) : '');
  const [volumes, setVolumes] = useState(String(order.packages?.length || 1));
  const [pickupDate, setPickupDate] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setBusy(true); setJob(null); setReview(null); setConfirmed(false); setError(''); setCustomer(order.shippingInfo);
    setCarrier('CTT'); setWeight(estimatedWeight > 0 ? String(estimatedWeight) : ''); setVolumes(String(order.packages?.length || 1)); setPickupDate('');
    if (!adminMutationsAvailable) { setBusy(false); return; }
    izigoOperation(order.id, 'load').then((result) => {
      if (active) { setJob(result.job as IzigoJob | null); setMode(String(result.mode)); setCustomer(result.customer as AdminOrder['shippingInfo'] || order.shippingInfo); }
    }).catch((cause) => { if (active) setError(cause.message); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [order.id]);
  useEffect(() => { setReview(null); setConfirmed(false); }, [carrier, weight, volumes, JSON.stringify(order.shippingInfo)]);
  const operate = async (action: string) => {
    if (action === 'create' && !window.confirm(mode === 'test' ? 'Criar um envio simulado IziGO, sem faturação?' : 'Criar um envio real e faturado na IziGO? A DPD marca a recolha ao criar.')) return;
    if (action === 'pickup' && !window.confirm('Marcar a recolha apenas deste envio? Não será possível juntar outros envios a esta recolha.')) return;
    if (action === 'close' && !window.confirm('Fechar este envio DPD? Depois do fecho não é possível anulá-lo pela API.')) return;
    if (action === 'cancel' && !window.confirm('Anular este envio na IziGO? A encomenda da loja mantém o seu estado.')) return;
    const popup = action === 'label' ? window.open('', '_blank') : null;
    setBusy(true); setError('');
    try {
      const result = await izigoOperation(order.id, action, { carrier, weight: Number(weight), volumes: Number(volumes), confirmed, confirmation: review?.confirmation, ...(pickupDate ? { date: pickupDate } : {}) });
      if (action === 'prepare') { setReview({ payload: result.payload as IzigoPayload, confirmation: String(result.confirmation) }); setConfirmed(false); }
      else if (action === 'label') {
        const bytes = Uint8Array.from(atob(String(result.pdf)), (char) => char.charCodeAt(0));
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        if (popup) { popup.opener = null; popup.location.href = url; }
        else { const link = document.createElement('a'); link.href = url; link.download = `izigo-${order.id}.pdf`; link.click(); }
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else { setJob(result.job as IzigoJob); setReview(null); setConfirmed(false); await onChanged?.(); }
    } catch (cause) {
      popup?.close();
      setError(cause instanceof Error ? cause.message : 'Não foi possível concluir o pedido.');
      // Reload the durable snapshot, including any lock or uncertain operation.
      if (action === 'create') { setReview(null); setConfirmed(false); }
      try { const result = await izigoOperation(order.id, 'load'); setJob(result.job as IzigoJob); setCustomer(result.customer as AdminOrder['shippingInfo'] || order.shippingInfo); } catch { /* Keep the original error. */ }
    } finally { setBusy(false); }
  };
  const shipment = job?.shipment;
  const locked = Boolean(job?.blocked || job?.operation);
  const pendingRequest = Boolean(job?.payload && !shipment);
  const canCreate = ['Pago', 'Processamento'].includes(order.status) && !order.awaitingCustomerConfirmation;
  const recipient = review?.payload.destinatario || job?.payload?.destinatario || {
    nome: customer?.name || '', morada: [customer?.street, customer?.doorNumber, customer?.addressExtra].filter(Boolean).join(', '),
    codigo_postal: customer?.zip || '', localidade: customer?.city || '', telefone: customer?.phone || '', pais: 'PT' as const,
    ...(mode !== 'test' && customer?.email ? { email: customer.email } : {}),
  };
  return <section className="account-link-panel" aria-label="Envios IziGO">
    <div><strong>IziGO · {mode === 'test' ? 'Testes — sem faturação' : 'Produção — envios faturados'}</strong><p>A morada de recolha é a da conta IziGO. Confirme o peso com a embalagem.</p></div>
    <p>Encomenda #{order.id.replace(/^#+/, '')} · <a href="/admin?tab=shipping">Consultar envios e recolhas conjuntas</a></p>
    <p><a href={IZIGO_SIMULATOR_URL} target="_blank" rel="noreferrer">Abrir simulador IziGO</a> · {IZIGO_PRICE_NOTICE}</p>
    <IzigoRecipientCard recipient={recipient} />
    {mode === 'test' && <p>Modo simulado: o e-mail do cliente não é enviado à IziGO.</p>}
    {error && <p role="alert" className="admin-error">{error}</p>}
    {job?.payload && <p>Referência: {job.payload.referencia} · {job.payload.transportadora} · {job.payload.peso_kg} kg · {job.payload.volumes} volume(s)</p>}
    {locked && <p role="alert">Operação por confirmar. Contacte a IziGO antes de repetir recolha ou fecho.</p>}
    {job?.linkConflict && <p role="alert">Envio criado, associação por confirmar: {job.linkConflict} <button type="button" className="save-button secondary" disabled={busy || locked} onClick={() => void operate('sync_order')}>Voltar a associar rastreio</button></p>}
    {(!shipment || shipment.estado === 'anulado') && <>
      {!pendingRequest && <div className="admin-form-row">
        <label>Transportadora<select value={carrier} disabled={busy} onChange={(event) => setCarrier(event.target.value)}><option>CTT</option><option>DPD</option></select></label>
        <label>Peso total (kg)<input type="number" min="0.01" max="1000" step="0.01" value={weight} disabled={busy} onChange={(event) => setWeight(event.target.value)} /></label>
        <label>Volumes<input type="number" min="1" max="99" step="1" value={volumes} disabled={busy} onChange={(event) => setVolumes(event.target.value)} /></label>
      </div>}
      {!pendingRequest && <><button type="button" className="save-button secondary" disabled={busy || locked || !adminMutationsAvailable || !canCreate} onClick={() => void operate('prepare')}>Rever dados do envio</button>
        {review && <><p>Confirmar {review.payload.transportadora} · {review.payload.peso_kg} kg · {review.payload.volumes} volume(s), com os dados apresentados acima.</p><label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Confirmo o destinatário, peso e volumes</label></>}
      </>}
      {pendingRequest && <p>O pedido está guardado. A repetição usa exatamente os mesmos dados e referência.</p>}
      {pendingRequest && job?.canDiscard && <button type="button" className="save-button secondary" disabled={busy || locked} onClick={() => void operate('discard_draft')}>Corrigir pedido recusado</button>}
      <button type="button" className="save-button" disabled={busy || locked || !adminMutationsAvailable || (!pendingRequest && (!canCreate || !review || !confirmed))} onClick={() => void operate('create')}>{busy ? 'A processar…' : pendingRequest ? 'Repetir pedido guardado' : 'Criar envio IziGO'}</button>
      {!canCreate && !pendingRequest && <p>Confirme o pagamento e os dados da encomenda antes de criar o envio.</p>}
    </>}
    {shipment && <>
      <p>{shipment.transportadora} · {shipment.numero_envio} · {shipment.estado}{shipment.numero_recolha ? ` · Recolha ${shipment.numero_recolha} em ${shipment.data_recolha}` : ''}</p>
      {shipment.aviso && <p role="status">{shipment.aviso}</p>}
      {mode === 'test' ? <p>O rastreio de demonstração não é enviado ao cliente. O estado da encomenda e o stock mantêm-se.</p> : <a href={`https://izigoexpress.pt/#/tracking?id=${encodeURIComponent(shipment.numero_envio)}`} target="_blank" rel="noreferrer">Rastrear envio</a>}
      {shipment.estado !== 'anulado' && <div className="admin-form-row">
        <button type="button" className="save-button secondary" disabled={busy} onClick={() => void operate('label')}>Abrir etiqueta oficial</button>
        {shipment.estado === 'pendente' && shipment.transportadora === 'CTT' && <><label>Data da recolha (opcional)<input type="date" value={pickupDate} disabled={busy || locked} onChange={(event) => setPickupDate(event.target.value)} /></label><button type="button" className="save-button secondary" disabled={busy || locked} onClick={() => void operate('pickup')}>Marcar recolha deste envio</button></>}
        {shipment.estado === 'pendente' && shipment.transportadora === 'DPD' && <button type="button" className="save-button secondary" disabled={busy || locked} onClick={() => void operate('close')}>Fechar envio DPD</button>}
        <button type="button" className="save-button secondary" disabled={busy || locked} onClick={() => void operate('cancel')}>Anular envio IziGO</button>
      </div>}
    </>}
  </section>;
}
