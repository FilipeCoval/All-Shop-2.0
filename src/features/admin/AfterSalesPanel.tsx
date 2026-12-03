import { useRef, useState } from 'react';
import { Plus, RotateCcw, Save } from 'lucide-react';
import type { AdminOrder, InventoryLot } from './adminTypes';
import { adminMutationsAvailable, saveAfterSales } from './adminMutations';
import { AFTER_SALES_KINDS, AFTER_SALES_STATES, AFTER_SALES_MONEY_LABELS, afterSalesImpact, afterSalesTotals, currentAfterSalesSerial, type AfterSalesCase, type AfterSalesMoneyKind } from '../../domain/afterSales';
import { inventoryLotPhysicalQuantity } from '../../domain/inventoryReceipt';
import { displayUnitCode } from './unitIdentity';

const euro = (value: number) => value.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const today = () => { const now = new Date(); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const entries = Object.entries;
type Run = (payload: Record<string, unknown>, success: string) => Promise<boolean>;
export function AfterSalesPanel({ order, cases, lots, onChanged }: { order: AdminOrder; cases: AfterSalesCase[]; lots: InventoryLot[]; onChanged: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState('');
  const [kind, setKind] = useState('EXCHANGE');
  const [reason, setReason] = useState(order.returnRequest?.reason ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const active = useRef(false);
  const retry = useRef({ signature: '', id: '' });
  const run: Run = async (payload, success) => {
    if (active.current) return false;
    active.current = true; setBusy(true); setError(''); setMessage('');
    const signature = JSON.stringify(payload);
    if (retry.current.signature !== signature) retry.current = { signature, id: crypto.randomUUID() };
    try {
      await saveAfterSales(order.id, { ...payload, operationId: retry.current.id });
      await onChanged();
      retry.current = { signature: '', id: '' };
      setMessage(success);
      return true;
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível guardar. O preenchimento foi mantido.'); return false; }
    finally { active.current = false; setBusy(false); }
  };
  const items = order.packages?.length ? order.packages.flatMap((pkg) => pkg.items ?? []) : order.items ?? [];
  const choices = items.flatMap((item, itemIndex) => Array.from({ length: Math.min(500, Number(item.quantity ?? 0)) }, (_, unitIndex) => {
    const serials = item.serialNumbers?.length ? item.serialNumbers : item.unitIds ?? [];
    return { itemIndex, unitIndex, name: item.name, variant: item.selectedVariant, serial: currentAfterSalesSerial(serials[unitIndex] ?? '', itemIndex, unitIndex, order.afterSalesUnits) };
  }));
  const totals = afterSalesTotals(cases);
  return <section className="after-sales-panel" aria-label="Devoluções e trocas">
    <header><div><h3>Devoluções e trocas</h3><p>Um processo por unidade. A venda original e os restantes artigos são preservados.</p></div>
      <button type="button" className="save-button secondary" disabled={busy || !adminMutationsAvailable} onClick={() => setCreating(!creating)}><Plus /> Abrir processo</button></header>
    <div className="after-sales-summary"><span>Impacto confirmado<strong>{euro(totals.confirmed)}</strong></span><span>A receber<strong>{euro(totals.pendingCredits)}</strong></span><span>Custos pendentes<strong>{euro(totals.pendingCosts)}</strong></span></div>
    {creating && <form onSubmit={async (event) => { event.preventDefault(); const [itemIndex, unitIndex] = selected.split(':').map(Number); if (await run({ operation: 'create', itemIndex, unitIndex, kind, reason }, 'Processo aberto. A unidade antiga continua bloqueada para venda.')) { setCreating(false); setSelected(''); setReason(''); } }}>
      <fieldset disabled={busy || !adminMutationsAvailable}><legend>Novo processo</legend>
        <label>Artigo / unidade<select required value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">Escolher uma unidade</option>{choices.map((choice) => <option key={choice.itemIndex + ':' + choice.unitIndex} value={choice.itemIndex + ':' + choice.unitIndex} disabled={cases.some((item) => item.state === 'OPEN' && item.itemIndex === choice.itemIndex && item.unitIndex === choice.unitIndex)}>{choice.name} · {choice.variant || 'Sem variante'} · {choice.serial || 'Unidade ' + (choice.unitIndex + 1)}</option>)}</select></label>
        <label>Tipo<select value={kind} onChange={(event) => setKind(event.target.value)}>{entries(AFTER_SALES_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Motivo<textarea required minLength={5} maxLength={600} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ex.: ecrã partido; devolução ao fornecedor e substituição direta" /></label>
        <button className="save-button"><Save /> Abrir processo</button>
      </fieldset>
    </form>}
    {!cases.length && !creating && <p className="field-help">Ainda não existem processos de pós-venda nesta encomenda.</p>}
    {cases.map((item) => <CaseEditor key={item.id + ':' + item.version} record={item} lots={lots} busy={busy} run={run} />)}
    {busy && <p role="status">A guardar e atualizar o inventário…</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p className="form-success" role="status">{message}</p>}
  </section>;
}

function CaseEditor({ record, lots, busy, run }: { record: AfterSalesCase; lots: InventoryLot[]; busy: boolean; run: Run }) {
  const [unitState, setUnitState] = useState(record.unitState);
  const [tracking, setTracking] = useState(record.tracking);
  const [notes, setNotes] = useState(record.notes);
  const [eventDate, setEventDate] = useState(today());
  const [source, setSource] = useState('DIRECT');
  const [serial, setSerial] = useState('');
  const [cost, setCost] = useState('');
  const [supplier, setSupplier] = useState('');
  const [replacementTracking, setReplacementTracking] = useState('');
  const [document, setDocument] = useState('');
  const [moneyKind, setMoneyKind] = useState<AfterSalesMoneyKind>('RETURN_SHIPPING');
  const [value, setValue] = useState('');
  const [moneyStatus, setMoneyStatus] = useState('CONFIRMED');
  const [moneyNote, setMoneyNote] = useState('');
  const [moneyReference, setMoneyReference] = useState('');
  const [moneyDate, setMoneyDate] = useState(today());
  const perform = (payload: Record<string, unknown>, success: string) => run({ ...payload, caseId: record.id, version: record.version }, success);
  const available = lots.filter((lot) => Number(lot.publicProductId) === record.productId && (lot.variant ?? '').trim().toLowerCase() === record.variant.trim().toLowerCase() && inventoryLotPhysicalQuantity(lot) > 0)
    .flatMap((lot) => (lot.units ?? []).filter((unit) => unit.status === 'AVAILABLE' && !unit.soldToOrder).map((unit) => ({ serial: displayUnitCode(unit), supplier: lot.supplierName })));
  const needsFinalDestination = record.unitState === 'AWAITING_RETURN' || record.unitState === 'RECEIVED';
  const finalDestinationHelp = record.unitState === 'AWAITING_RETURN'
    ? 'Passo pendente: confirme primeiro quando a unidade antiga chegar. Depois indique se foi enviada ao fornecedor, devolvida ao cliente, abatida ou se não houve devolução física.'
    : 'Passo pendente: a unidade antiga está recebida e bloqueada para venda. Quando a entregar aos correios, escolha “Enviado ao fornecedor”, indique o rastreio e carregue em “Guardar acompanhamento”.';
  const reasonAction = (operation: string, extra: Record<string, unknown> = {}) => {
    const note = window.prompt(operation === 'close' ? 'Conclusão do processo:' : 'Motivo da correção / reabertura (mínimo 5 caracteres):');
    if (note) void perform({ operation, note, date: eventDate, ...extra }, 'Alteração registada no histórico.');
  };
  return <details className="after-sales-case" open={record.state === 'OPEN'}>
    <summary><span><strong>{AFTER_SALES_KINDS[record.kind]} · {record.name}</strong><small>{record.originalSerial || 'Sem S/N'} · {record.state === 'OPEN' ? 'Em acompanhamento' : 'Concluído'}</small></span></summary>
    <p>{record.reason}</p>
    <p className="field-help">Aberto em {new Date(record.createdAt).toLocaleDateString('pt-PT')} · {record.createdBy}</p>
    {record.replacement && <div className="after-sales-replacement"><strong>S/N atual: {record.replacement.serial}</strong><span>Substituiu {record.originalSerial || 'a unidade original'} · {euro(record.replacement.cost)}</span><small>{record.replacement.source === 'DIRECT' ? 'Enviado diretamente pelo fornecedor' : 'Retirado do nosso stock'} · {record.replacement.date}{record.replacement.tracking ? ' · Rastreio: ' + record.replacement.tracking : ''}</small></div>}
    <fieldset disabled={busy || !adminMutationsAvailable}>
      <label>Data do próximo movimento<input type="date" required max={today()} value={eventDate} onChange={(event) => setEventDate(event.target.value)} /></label>
      {record.state === 'OPEN' ? <>
        <form onSubmit={(event) => { event.preventDefault(); void perform({ operation: 'update', unitState, tracking, notes }, 'Acompanhamento atualizado.'); }}>
          <div className="after-sales-fields"><label>Destino da unidade antiga<select value={unitState} onChange={(event) => setUnitState(event.target.value as typeof unitState)}>{entries(AFTER_SALES_STATES).map(([value, label]) => <option key={value} value={value} disabled={value === 'RETURNED_TO_STOCK' && record.unitState !== 'RETURNED_TO_STOCK'}>{label}</option>)}</select></label><label>Rastreio da devolução<input maxLength={160} value={tracking} onChange={(event) => setTracking(event.target.value)} /></label></div>
          <label>Notas / acompanhamento<textarea maxLength={1600} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          <button className="save-button secondary"><Save /> Guardar acompanhamento</button>
        </form>
        {record.unitState === 'RECEIVED' && record.originalSerial && <button type="button" className="save-button secondary" onClick={() => { if (window.confirm('Confirma que inspecionou a unidade, está em condições de revenda e deve voltar a ficar disponível? Não use para artigos avariados.')) reasonAction('restock', { inspected: true }); }}>Repor no stock após inspeção</button>}
        {!record.replacement && record.kind !== 'REFUND' && <details className="after-sales-form"><summary>Registar substituição expedida</summary><form onSubmit={(event) => { event.preventDefault(); if (window.confirm('Confirmar o S/N enviado e registar o custo da substituição? Esta ação não cria uma segunda venda.')) void perform({ operation: 'replace', source, serial, cost, supplier, tracking: replacementTracking, reference: document, date: eventDate }, 'Substituição e custo registados, sem duplicar a venda.'); }}>
          <p className="field-help">Preencha depois de conhecer o S/N efetivamente enviado. O custo é registado uma única vez com esta ação.</p>
          <label>Origem<select value={source} onChange={(event) => { setSource(event.target.value); setSerial(''); }}><option value="DIRECT">Comprado e enviado diretamente pelo fornecedor</option><option value="STOCK">Unidade disponível no nosso stock</option></select></label>
          {source === 'STOCK' ? <label>S/N disponível<select required value={serial} onChange={(event) => setSerial(event.target.value)}><option value="">Selecionar unidade</option>{available.map((unit) => <option key={unit.serial} value={unit.serial}>{unit.serial} · {unit.supplier}</option>)}</select></label> : <>
            <div className="after-sales-fields"><label>Novo S/N<input required maxLength={160} value={serial} onChange={(event) => setSerial(event.target.value)} /></label><label>Custo de compra (€)<input required inputMode="decimal" value={cost} onChange={(event) => setCost(event.target.value)} placeholder="42,00" /></label></div>
            <label>Fornecedor<input maxLength={160} value={supplier} onChange={(event) => setSupplier(event.target.value)} /></label>
          </>}
          <div className="after-sales-fields"><label>Rastreio da substituição<input maxLength={160} value={replacementTracking} onChange={(event) => setReplacementTracking(event.target.value)} /></label><label>Documento / ligação ao comprovativo<input maxLength={500} value={document} onChange={(event) => setDocument(event.target.value)} /></label></div>
          <button className="save-button"><Save /> Confirmar substituição</button>
        </form></details>}
        <details className="after-sales-form"><summary>Adicionar custo ou reembolso</summary><form onSubmit={async (event) => { event.preventDefault(); if (await perform({ operation: 'money', kind: moneyKind, amount: value, status: moneyStatus, note: moneyNote, reference: moneyReference, date: moneyDate }, 'Movimento financeiro registado.')) { setValue(''); setMoneyNote(''); setMoneyReference(''); } }}>
          <p className="field-help">Não repita o custo da compra da substituição: é incluído automaticamente com o novo S/N. Registe cada percurso de portes em separado.</p>
          <label>Movimento<select value={moneyKind} onChange={(event) => setMoneyKind(event.target.value as AfterSalesMoneyKind)}>{entries(AFTER_SALES_MONEY_LABELS).filter(([value]) => !['REPLACEMENT_COST', 'STOCK_RECOVERY'].includes(value)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <div className="after-sales-fields"><label>Valor (€)<input required inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} /></label><label>Estado<select value={moneyStatus} onChange={(event) => setMoneyStatus(event.target.value)}><option value="CONFIRMED">Confirmado — pago / recebido</option><option value="PENDING">Pendente — ainda não pago / recebido</option></select></label></div>
          <label>Data de pagamento / registo<input type="date" required max={today()} value={moneyDate} onChange={(event) => setMoneyDate(event.target.value)} /></label>
          <label>Descrição<input required minLength={3} maxLength={600} value={moneyNote} onChange={(event) => setMoneyNote(event.target.value)} placeholder="Ex.: portes da cliente para a Alemanha" /></label>
          <label>Documento / ligação ao comprovativo<input maxLength={500} value={moneyReference} onChange={(event) => setMoneyReference(event.target.value)} /></label>
          <button className="save-button"><Plus /> Registar movimento</button>
        </form></details>
      </> : <button className="save-button secondary" onClick={() => reasonAction('reopen')}><RotateCcw /> Reabrir processo</button>}
      <h4>Custos e reembolsos</h4>
      {!record.money.length && <p className="field-help">Sem movimentos. Um reembolso prometido deve ser registado como pendente.</p>}
      <div className="after-sales-ledger">{record.money.map((entry) => <article key={entry.id}><div><strong>{entry.reversalOf ? 'Estorno · ' : ''}{AFTER_SALES_MONEY_LABELS[entry.kind]}</strong><span>{entry.note}</span><small>{entry.date} · {entry.status === 'PENDING' ? 'Pendente' : entry.status === 'CANCELLED' ? 'Cancelado' : 'Confirmado'}{entry.reversedBy ? ' · Estornado' : ''}</small>{entry.reference && <small>Documento: {entry.reference}</small>}</div><b>{euro(afterSalesImpact(entry))}</b>{record.state === 'OPEN' && <div className="after-sales-actions">{entry.status === 'PENDING' && <><button type="button" onClick={() => { if (window.confirm('Confirma que o valor foi efetivamente pago / recebido na data indicada acima?')) void perform({ operation: 'settle', entryId: entry.id, date: eventDate }, 'Movimento confirmado e incluído no relatório.'); }}>Confirmar pagamento / receção</button><button type="button" onClick={() => reasonAction('cancel_money', { entryId: entry.id })}>Cancelar previsão</button></>}{entry.status === 'CONFIRMED' && !entry.automatic && !entry.reversalOf && !entry.reversedBy && <button type="button" onClick={() => reasonAction('reverse', { entryId: entry.id })}>Estornar erro</button>}</div>}</article>)}</div>
      {record.state === 'OPEN' && needsFinalDestination && <p className="after-sales-next-step" role="status"><strong>Falta dar destino à unidade antiga.</strong>{finalDestinationHelp}</p>}
      {record.state === 'OPEN' && <button type="button" className="save-button secondary" disabled={needsFinalDestination} onClick={() => reasonAction('close')}>{needsFinalDestination ? 'Falta indicar o destino final' : 'Concluir processo'}</button>}
    </fieldset>
    <details><summary>Histórico deste processo</summary><ol className="after-sales-history">{record.history.slice().reverse().map((entry, index) => <li key={index}><strong>{entry.text}</strong><small>{new Date(entry.date).toLocaleString('pt-PT')} · {entry.actor}</small></li>)}</ol></details>
  </details>;
}
