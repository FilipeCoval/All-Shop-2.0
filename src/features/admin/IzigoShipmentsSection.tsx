import { useEffect, useState } from 'react';
import { izigoOperation } from './adminMutations';
import { IZIGO_PRICE_NOTICE, IZIGO_SIMULATOR_URL, izigoTrackingUrl, type IzigoJob } from '../../domain/izigoShipping';
import type { AdminOrder } from './adminTypes';
import '../../styles/izigoShipping.css';

type ListedJob = IzigoJob & { id: string; recipientName: string; city: string; weight: number; volumes: number };
export function IzigoShipmentsSection({ orders, search = '', onOrder, onChanged }: { orders: AdminOrder[]; search?: string; onOrder: (order: AdminOrder) => void; onChanged?: () => Promise<void> }) {
  const [jobs, setJobs] = useState<ListedJob[]>([]), [cursor, setCursor] = useState<string | null>(null);
  const [mode, setMode] = useState('test'), [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [selected, setSelected] = useState<string[]>([]), [date, setDate] = useState(''), [confirmed, setConfirmed] = useState(false), [showPreview, setShowPreview] = useState(false), [status, setStatus] = useState('all');
  const load = async (after?: string) => {
    setBusy(true); setError('');
    try { const result = await izigoOperation('', 'list', { ...(after ? { cursor: after } : {}) }); setJobs((current) => after ? [...current, ...result.jobs as ListedJob[]] : result.jobs as ListedJob[]); setMode(String(result.mode)); setCursor(result.nextCursor as string | null); if (!after) { setSelected([]); setConfirmed(false); } }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os envios.'); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, []);
  const visible = jobs.filter(job => (showPreview || job.source !== 'preview') && (status === 'all' || job.shipment?.estado === status)
    && `${job.orderId} ${job.recipientName} ${job.city} ${job.shipment?.numero_envio || ''}`.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')));
  const selectable = (job: ListedJob) => !job.blocked && job.shipment?.transportadora === 'CTT' && job.shipment.estado === 'pendente' && job.shipment.recolha === 'depois';
  const pickup = async () => {
    if (!window.confirm(`${mode === 'test' ? 'Simular' : 'Marcar'} uma só recolha CTT para ${selected.length} envios? Não poderá acrescentar outros envios a esta recolha.`)) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await izigoOperation('', 'pickup_batch', { jobIds: selected, date, pickupConfirmed: confirmed });
      const pickup = result.pickup as { numero_recolha: string; data_recolha: string };
      setMessage(`Recolha ${pickup.numero_recolha} confirmada para ${pickup.data_recolha}, ${result.count} envio(s).`);
      await load(); await onChanged?.();
    } catch (cause) { const message = cause instanceof Error ? cause.message : 'A recolha não foi confirmada.'; await load(); setError(message); }
    finally { setBusy(false); }
  };
  return <section className="izigo-workspace" aria-label="Envios da loja">
    <div className="account-link-panel"><h2>Envios IziGO · {mode === 'test' ? 'Simulação, sem faturação' : 'Produção'}</h2>
      <p><a href={IZIGO_SIMULATOR_URL} target="_blank" rel="noreferrer">Abrir simulador IziGO</a> · {IZIGO_PRICE_NOTICE}</p>
      <p>Os estados indicam criação, fecho e recolha na IziGO. A API não fornece atualizações automáticas do percurso da transportadora.</p>
      <div className="admin-form-row"><label>Estado<select value={status} onChange={event => setStatus(event.target.value)}><option value="all">Todos</option><option value="pendente">Pendentes</option><option value="enviado">Com recolha / fechados</option><option value="anulado">Anulados</option></select></label>
        <label><input type="checkbox" checked={showPreview} onChange={event => { setShowPreview(event.target.checked); setSelected([]); setConfirmed(false); }} /> Incluir dados fictícios do Preview</label>
        <button className="save-button secondary" disabled={busy} onClick={() => void load()}>Atualizar envios</button></div>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}{message && <p role="status" className="form-success">{message}</p>}
    <div className="table-scroll"><table><thead><tr><th>Recolha</th><th>Encomenda / destinatário</th><th>Transportadora</th><th>Envio / estado</th><th>Recolha marcada</th><th>Ações</th></tr></thead><tbody>
      {visible.map(job => { const order = orders.find(item => item.id.replace(/^#+/, '') === job.orderId); return <tr key={job.id}>
        <td><input aria-label={`Selecionar ${job.orderId}`} type="checkbox" disabled={busy || !selectable(job) || (!selected.includes(job.id) && selected.length >= 50)} checked={selected.includes(job.id)} onChange={event => { setSelected(current => event.target.checked ? [...current, job.id] : current.filter(id => id !== job.id)); setConfirmed(false); }} /></td>
        <td><strong>#{job.orderId}</strong><br />{job.recipientName} · {job.city}{job.source === 'preview' && <small> · Dados fictícios</small>}</td>
        <td>{job.shipment?.transportadora || 'Pedido guardado'}<br />{job.weight} kg · {job.volumes} volume(s)</td>
        <td>{job.shipment?.numero_envio || 'Por confirmar'}<br />{job.shipment?.estado || 'Pedido por confirmar'}{job.blocked && <p>Operação por confirmar com a IziGO.</p>}{job.linkConflict && <p>{job.linkConflict}</p>}</td>
        <td>{job.shipment?.numero_recolha || '—'}<br />{job.shipment?.data_recolha || ''}</td>
        <td>{order && <button className="save-button secondary" onClick={() => onOrder(order)}>Abrir encomenda</button>}{mode === 'live' && job.shipment && job.shipment.estado !== 'anulado' && <a href={izigoTrackingUrl(job.shipment.numero_envio)} target="_blank" rel="noreferrer">Rastrear</a>}</td>
      </tr>; })}
      {!visible.length && <tr><td colSpan={6}>Não há envios nesta página com estes filtros. Prepare o envio nos detalhes de uma encomenda.</td></tr>}
    </tbody></table></div>
    {cursor && <button className="save-button secondary" disabled={busy} onClick={() => void load(cursor)}>Carregar mais envios</button>}
    <div className="account-link-panel"><h3>Preparar recolha CTT conjunta</h3><p>{selected.length}/50 envios selecionados. A morada é a da conta IziGO; confirme-a antes de marcar. Não é possível juntar envios a uma recolha já marcada.</p>
      <ul aria-label="Envios selecionados">{jobs.filter(job => selected.includes(job.id)).map(job => <li key={job.id}>#{job.orderId} · {job.shipment?.numero_envio} · {job.recipientName} · {job.city}</li>)}</ul>
      <label>Data da recolha (opcional)<input type="date" value={date} onChange={event => { setDate(event.target.value); setConfirmed(false); }} /></label>
      <label><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> Confirmo os envios selecionados e a mesma morada de recolha na conta IziGO</label>
      <button className="save-button" disabled={busy || !selected.length || !confirmed} onClick={() => void pickup()}>Marcar recolha CTT conjunta</button>
      <p>Se o resultado ficar por confirmar, os envios ficam bloqueados para evitar recolhas repetidas. Contacte a IziGO antes de repetir.</p>
    </div>
  </section>;
}
