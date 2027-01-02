import { BellRing, CheckCircle2, ChevronDown, ClipboardCopy, Database, Download, Eye, Image as ImageIcon, Mail, Megaphone, Pencil, Plus, Send, ShieldCheck, Trash2 } from 'lucide-react';
import { FormEvent, useMemo, useState } from 'react';
import type { AdminAuditEntry, AdminSnapshot, AdminUser, StockAlert, StockGroup, StoreCategory } from './adminTypes';
import { adminMutationsAvailable, closeStockWaitlist, deleteCategory, notifyStockWaitlist, sendMarketingPush } from './adminMutations';

type WaitlistGroup = {
  key: string;
  productId: number;
  productName: string;
  variantName: string;
  alerts: StockAlert[];
  available: number;
};

const normaliseWaitlistKey = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt');

export function StockWaitlistSection({ alerts, groups, onChanged }: { alerts: StockAlert[]; groups: StockGroup[]; onChanged: () => Promise<void> }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [draft, setDraft] = useState({ title: '', body: '', link: 'https://www.all-shop.net' });
  const [busy, setBusy] = useState<'push' | 'close' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const pending = useMemo(() => alerts.filter((alert) => alert.status !== 'NOTIFIED'), [alerts]);
  const waitlist = useMemo(() => {
    const entries = new Map<string, WaitlistGroup>();
    for (const alert of pending) {
      const productId = Number(alert.productId);
      if (!Number.isInteger(productId) || productId <= 0) continue;
      const variantName = String(alert.variantName ?? '').trim();
      const key = `${productId}:${normaliseWaitlistKey(variantName)}`;
      const stock = groups.find((group) => Number(group.productId) === productId);
      const current = entries.get(key);
      const next: WaitlistGroup = current ?? {
        key,
        productId,
        productName: String(alert.productName ?? stock?.name ?? `Produto ${productId}`),
        variantName,
        alerts: [],
        available: Math.max(0, Number(stock?.available ?? 0)),
      };
      next.alerts.push(alert);
      entries.set(key, next);
    }
    return [...entries.values()].sort((left, right) => right.alerts.length - left.alerts.length || left.productName.localeCompare(right.productName, 'pt'));
  }, [groups, pending]);

  const openComposer = (group: WaitlistGroup) => {
    setExpanded(group.key); setError(null); setMessage(null);
    setDraft({
      title: `${group.productName} já está disponível`,
      body: `O artigo que pediu já chegou à All-Shop.${group.variantName ? ` Versão: ${group.variantName}.` : ''} Stock limitado.`,
      link: `https://www.all-shop.net/#/product/${group.productId}`,
    });
  };
  const copyEmails = async (group: WaitlistGroup) => {
    const emails = [...new Set(group.alerts.map((alert) => String(alert.email ?? '').trim().toLowerCase()).filter(Boolean))].join(', ');
    try { await navigator.clipboard.writeText(emails); setMessage(`${group.alerts.length} email(s) copiados para BCC.`); }
    catch { setError('Não foi possível copiar automaticamente. Selecione os emails manualmente.'); }
  };
  const sendPush = async (group: WaitlistGroup) => {
    if (!draft.title.trim() || !draft.body.trim()) { setError('Preencha o título e a mensagem do aviso.'); return; }
    if (!window.confirm(`Enviar o aviso push aos ${group.alerts.length} cliente(s) desta lista?`)) return;
    setBusy('push'); setError(null); setMessage(null);
    try {
      const result = await notifyStockWaitlist({ alertIds: group.alerts.map((alert) => alert.id), ...draft });
      setMessage(`${Number(result.sentCount ?? 0)} aviso(s) push enviado(s). Os restantes podem ser avisados por email com “Copiar BCC”.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível enviar os avisos.'); }
    finally { setBusy(null); }
  };
  const close = async (group: WaitlistGroup) => {
    if (!window.confirm(`Marcar os ${group.alerts.length} pedido(s) como avisados? Esta ação remove-os da lista ativa.`)) return;
    setBusy('close'); setError(null); setMessage(null);
    try {
      const result = await closeStockWaitlist(group.alerts.map((alert) => alert.id));
      setMessage(`${Number(result.closedCount ?? group.alerts.length)} pedido(s) marcados como avisados.`);
      setExpanded(null); await onChanged();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível fechar os avisos.'); }
    finally { setBusy(null); }
  };

  return <div className="waitlist-section">
    <article className="waitlist-hero"><div><p className="eyebrow">Clientes interessados</p><h2><BellRing /> Lista de espera</h2><p>Avise quem pediu um artigo esgotado, sem perder nenhum contacto.</p></div><strong>{pending.length}<small>pedidos ativos</small></strong></article>
    {message && <p className="form-success">{message}</p>}{error && <p className="form-error">{error}</p>}
    <div className="waitlist-grid">{waitlist.map((group) => <article className="admin-panel waitlist-card" key={group.key}>
      <header><div><p className="eyebrow">{group.variantName || 'Qualquer versão'}</p><h3>{group.productName}</h3><p>{group.alerts.length} cliente(s) à espera · {group.available} unidade(s) livres no total</p></div><span className={group.available > 0 ? 'waitlist-stock-ready' : 'waitlist-stock-empty'}>{group.available > 0 ? 'Stock disponível' : 'Sem stock'}</span></header>
      <div className="waitlist-emails">{group.alerts.slice(0, 4).map((alert) => <span key={alert.id}>{alert.email}</span>)}{group.alerts.length > 4 && <span>+ {group.alerts.length - 4} contactos</span>}</div>
      <div className="waitlist-actions"><button className="secondary-button" type="button" onClick={() => void copyEmails(group)}><ClipboardCopy /> Copiar BCC</button><button className="save-button" type="button" onClick={() => expanded === group.key ? setExpanded(null) : openComposer(group)}><Mail /> Preparar aviso</button></div>
      {expanded === group.key && <div className="waitlist-composer">
        <label className="editor-field"><span>Título do aviso</span><input maxLength={120} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
      <label className="editor-field"><span>Mensagem</span><textarea rows={3} maxLength={500} value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} /></label>
        <label className="editor-field"><span>Destino ao abrir</span><input type="url" value={draft.link} onChange={(event) => setDraft({ ...draft, link: event.target.value })} /></label>
        <p className="safe-action-note">O push só chega a quem tem a app e autorizou notificações. Para email, copie os contactos para BCC e marque como avisados quando terminar.</p>
        <div><button className="secondary-button" type="button" disabled={!adminMutationsAvailable || busy !== null} onClick={() => void sendPush(group)}><Send /> {busy === 'push' ? 'A enviar…' : 'Enviar push'}</button><button className="save-button" type="button" disabled={!adminMutationsAvailable || busy !== null} onClick={() => void close(group)}><CheckCircle2 /> {busy === 'close' ? 'A fechar…' : 'Marcar como avisados'}</button></div>
      </div>}
    </article>)}</div>
    {!waitlist.length && <article className="admin-panel waitlist-empty"><CheckCircle2 /><div><h3>Sem clientes em espera</h3><p>Os novos pedidos feitos em “Avise-me quando chegar” aparecerão aqui.</p></div></article>}
    {!adminMutationsAvailable && <p className="safe-action-note utility-note">O envio e fecho dos avisos ficam disponíveis no ambiente Vercel.</p>}
  </div>;
}

export function CategoriesSection({ categories, search, onCreate, onEdit, onChanged }: { categories: StoreCategory[]; search: string; onCreate: () => void; onEdit: (category: StoreCategory) => void; onChanged: () => Promise<void> }) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const visible = categories.filter((category) => String(category.name ?? '').toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')));

  const remove = async (category: StoreCategory) => {
    if (!adminMutationsAvailable || !window.confirm(`Apagar a categoria “${category.name ?? 'Sem nome'}”?`)) return;
    setBusyId(category.id); setError(null);
    try { await deleteCategory(category.id); await onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível apagar a categoria.'); }
    finally { setBusyId(null); }
  };

  return <div className="admin-table-card">
    <div className="table-heading"><div><h2>Categorias da loja</h2><p>Organizam o menu e a navegação do catálogo público.</p></div><div className="table-heading-actions"><span>{visible.length} categorias</span><button className="heading-action" onClick={onCreate}><Plus /> Nova categoria</button></div></div>
    {error && <p className="inline-error">{error}</p>}
    <div className="category-admin-grid">{visible.map((category) => <article key={category.id}>
      <div className="category-admin-image">{category.image ? <img src={category.image} alt="" /> : <ImageIcon />}</div>
      <div><small>Posição {Number(category.order ?? 0)}</small><strong>{category.name ?? 'Sem nome'}</strong></div>
      <button className="icon-button" onClick={() => onEdit(category)} title="Editar"><Pencil /></button>
      <button className="icon-button danger" disabled={!adminMutationsAvailable || busyId === category.id} onClick={() => void remove(category)} title="Apagar"><Trash2 /></button>
    </article>)}</div>
    {!visible.length && <p className="empty-inline spacious">Nenhuma categoria encontrada.</p>}
    {!adminMutationsAvailable && <p className="safe-action-note utility-note">A edição e eliminação serão ativadas no ambiente Vercel de testes.</p>}
  </div>;
}
export function BackupsSection({ data }: { data: AdminSnapshot }) {
  const exportBackup = () => {
    const payload = { exportedAt: new Date().toISOString(), format: 'all-shop-3-backup-v1', collections: data };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `all-shop-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };
  const records = data.products.length + data.lots.length + data.orders.length + data.users.length + data.coupons.length + data.tickets.length + data.imports.length + data.requests.length + data.categories.length;
  return <div className="backup-grid">
    <article className="admin-panel backup-main"><span className="backup-icon"><Database /></span><div><p className="eyebrow">Cópia manual</p><h2>Exportar dados administrativos</h2><p>Cria um ficheiro JSON com os dados que a dashboard acabou de carregar. Não altera a base de dados.</p></div><button className="save-button" onClick={exportBackup}><Download /> Descarregar cópia</button></article>
    <article className="backup-stat"><strong>{records}</strong><span>registos nesta cópia</span></article>
    <article className="backup-stat"><strong>{data.products.length}</strong><span>produtos públicos</span></article>
    <article className="backup-stat"><strong>{data.orders.length}</strong><span>encomendas</span></article>
    <article className="admin-panel backup-note"><ShieldCheck /><div><h3>Exportação segura</h3><p>O ficheiro só é criado no seu navegador e fica na pasta de transferências. A reposição automática será ligada apenas depois de testarmos o novo servidor.</p></div></article>
  </div>;
}

export function MarketingSection({ users, onSent }: { users: AdminUser[]; onSent: () => Promise<void> }) {
  const [form, setForm] = useState({ title: '', body: '', image: '', link: 'https://www.all-shop.net', target: 'admins', notificationKind:'campaigns' });
  const [busy, setBusy] = useState(false); const [result, setResult] = useState<string | null>(null); const [error, setError] = useState<string | null>(null);
  const devices = useMemo(() => new Set(users.flatMap((user) => [...(user.deviceTokens ?? []), ...(user.fcmToken ? [user.fcmToken] : [])])).size, [users]);
  const preview = async () => {
    setBusy(true); setError(null); setResult(null);
    try { const response = await sendMarketingPush({ action: 'preview_push', target: form.target, notificationKind: form.notificationKind }); setResult(String(response.message)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível verificar os destinatários.'); }
    finally { setBusy(false); }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!window.confirm(`Enviar esta notificação para ${form.target === 'admins' ? 'os administradores' : 'todos os dispositivos registados'}?`)) return;
    setBusy(true); setError(null); setResult(null);
    try {
      const response = await sendMarketingPush(form);
      const serverMessage = typeof response.message === 'string' ? response.message : '';
      setResult(serverMessage || `${Number(response.sentCount ?? 0)} de ${Number(response.devices ?? 0)} dispositivos aceites pelo serviço; ${Number(response.failureCount ?? 0)} falharam. Confirme a receção nos aparelhos: aceite não é garantia de entrega pelo sistema operativo.`);
      if (Number(response.failureCount ?? 0) > 0) {
        const codes = Object.keys((response.errors || {}) as Record<string, unknown>);
        setError(codes.some(code => /credential|authentication|sender-id/i.test(code))
          ? 'Existem falhas de configuração Firebase nas notificações. Consulte este envio no Histórico antes de repetir.'
          : 'Alguns dispositivos falharam. Volte a ativar as notificações nesses aparelhos; registos expirados são removidos automaticamente. Repetir para todo o público também volta a avisar quem já recebeu.');
      }
      setForm((current) => ({ ...current, title: '', body: '', image: '' }));
      await onSent();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível enviar a campanha.'); }
    finally { setBusy(false); }
  };
  return <div className="marketing-grid">
    <article className="marketing-hero"><div><p className="eyebrow">Comunicação</p><h2><Megaphone /> Central de campanhas</h2><p>Envie notificações para os clientes que aceitaram recebê-las.</p></div><div><strong>{devices}</strong><span>dispositivos registados</span></div></article>
    <form className="admin-panel marketing-form" onSubmit={submit}><header><BellRing /><div><h3>Nova notificação</h3><p>Comece por um teste só para administradores, nos vários aparelhos.</p></div></header>
      <label className="editor-field"><span>Título</span><input maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Ex.: Novidades acabaram de chegar" required /></label>
      <label className="editor-field"><span>Categoria da notificação</span><select value={form.notificationKind} onChange={event=>setForm({...form,notificationKind:event.target.value})}><option value="campaigns">Campanhas e recompensas</option><option value="news">Novidades da loja</option><option value="stock">Alertas de stock</option></select></label>
      <label className="editor-field"><span>Mensagem</span><textarea rows={4} maxLength={500} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} required /></label>
      <div className="form-grid"><label className="editor-field"><span>Público</span><select value={form.target} onChange={(event) => setForm({ ...form, target: event.target.value })}><option value="admins">Só administradores (teste)</option><option value="all">Clientes com notificações autorizadas</option></select></label><label className="editor-field"><span>Destino ao abrir</span><input type="url" value={form.link} onChange={(event) => setForm({ ...form, link: event.target.value })} required /></label></div>
      <label className="editor-field"><span>Imagem HTTPS (opcional)</span><input type="url" value={form.image} onChange={(event) => setForm({ ...form, image: event.target.value })} placeholder="https://…" /></label>
      <button type="button" className="secondary-button" disabled={!adminMutationsAvailable || busy} onClick={() => void preview()}><Eye /> Verificar destinatários (sem enviar)</button>
      {!adminMutationsAvailable && <p className="safe-action-note">O envio será ativado apenas no ambiente Vercel de testes.</p>}{result && <p className="form-success">{result}</p>}{error && <p className="form-error">{error}</p>}
      <button className="save-button marketing-submit" disabled={!adminMutationsAvailable || busy || !form.title || !form.body}><Send /> {busy ? 'A enviar…' : 'Rever e enviar'}</button>
    </form>
    <article className="admin-panel marketing-help"><h3>Proteções incluídas</h3><p>Apenas administradores autenticados podem enviar. Cada aparelho autorizado recebe o envio, mesmo com a mesma conta. Duplicados são removidos e registos inválidos são limpos. No iPhone, instale a PWA no ecrã principal (iOS 16.4+). A APK Android precisa da versão com notificações nativas. Permissões, modo silencioso e poupança de bateria dependem de cada aparelho.</p></article>
  </div>;
}

export function AuditSection({ entries, search }: { entries: AdminAuditEntry[]; search: string }) {
  const [typeFilter, setTypeFilter] = useState('all');
  const [operationFilter, setOperationFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const targetTypes = [...new Set(entries.map((entry) => entry.targetType).filter(Boolean) as string[])].sort((left, right) => left.localeCompare(right, 'pt'));
  const visible = entries.filter((entry) => {
    const indexed = [entry.action, entry.targetId, entry.targetType, entry.targetLabel, entry.adminEmail, entry.summary, ...(entry.changedFields ?? [])].join(' ').toLocaleLowerCase('pt');
    return indexed.includes(search.toLocaleLowerCase('pt'))
      && (typeFilter === 'all' || entry.targetType === typeFilter)
      && (operationFilter === 'all' || auditOperation(entry) === operationFilter);
  });
  const detailedCount = entries.filter((entry) => (entry.changes?.length ?? 0) > 0).length;
  return <section className="audit-workspace"><div className="audit-hero"><div><p className="eyebrow">Rasto de alterações</p><h2>Histórico completo</h2><p>Daqui para a frente, cada alteração importante guarda o alvo, o que mudou, os valores antes/depois e quem a fez.</p></div><div><strong>{entries.length}</strong><span>registos recentes</span></div></div><div className="audit-summary"><article><strong>{detailedCount}</strong><span>com detalhe antes/depois</span></article><article><strong>{entries.filter((entry) => auditOperation(entry) === 'CRIADO').length}</strong><span>criações</span></article><article><strong>{entries.filter((entry) => auditOperation(entry) === 'ALTERADO').length}</strong><span>alterações</span></article><article><strong>{entries.filter((entry) => auditOperation(entry) === 'APAGADO').length}</strong><span>eliminação(ões)</span></article></div><div className="admin-table-card audit-panel"><div className="table-heading"><div><h2>Registo administrativo</h2><p>Os registos antigos mostram a ação; os novos também mostram os campos alterados.</p></div><span>{visible.length} de {entries.length}</span></div><div className="audit-filters"><label>Tipo<select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}><option value="all">Todos os tipos</option>{targetTypes.map((type) => <option value={type} key={type}>{type}</option>)}</select></label><label>Operação<select value={operationFilter} onChange={(event) => setOperationFilter(event.target.value)}><option value="all">Todas as operações</option><option value="CRIADO">Criações</option><option value="ALTERADO">Alterações</option><option value="APAGADO">Eliminações</option></select></label></div><div className="audit-list">{visible.map((entry) => { const expanded = expandedId === entry.id; const changes = entry.changes ?? []; return <article className={expanded ? 'expanded' : ''} key={entry.id}><button className="audit-row" type="button" onClick={() => setExpandedId(expanded ? null : entry.id)} aria-expanded={expanded}><span className={`audit-operation ${auditOperation(entry).toLocaleLowerCase('pt')}`}>{auditOperation(entry)}</span><span className="audit-action"><strong>{auditLabel(entry.action)}</strong><small>{entry.summary || entry.action || 'Ação administrativa'}</small></span><span className="audit-target"><strong>{entry.targetLabel || entry.targetType || entry.targetId || 'Alvo não disponível'}</strong><small>{entry.targetType ? `${entry.targetType}${entry.targetId ? ` · ${entry.targetId}` : ''}` : entry.targetId || 'Registo antigo'}</small></span><span className="audit-actor"><strong>{entry.actorType === 'CLIENT' ? 'Cliente' : entry.actorType === 'SYSTEM' ? 'Sistema' : entry.adminEmail || 'Administrador'}</strong><small>{formatAuditDate(entry.createdAt)}</small></span><ChevronDown /></button>{expanded && <div className="audit-expanded">{changes.length ? <div className="audit-change-list"><div><span>Campo</span><span>Antes</span><span>Depois</span></div>{changes.map((change, index) => <div key={`${entry.id}:${change.field}:${index}`}><strong>{auditFieldLabel(change.field)}</strong><span>{change.before || '—'}</span><span>{change.after || '—'}</span></div>)}</div> : <p className="audit-legacy-note"><Eye /> Este é um registo anterior ao histórico detalhado. Confirma a ação e a data, mas não tem os valores antes/depois.</p>}{entry.details && Object.keys(entry.details).length > 0 && <p className="audit-details">Informação adicional: {Object.entries(entry.details).map(([key, value]) => `${auditFieldLabel(key)}: ${String(value ?? '—')}`).join(' · ')}</p>}</div>}</article>; })}</div>{!visible.length && <p className="empty-inline spacious">Não existem registos para estes filtros.</p>}</div></section>;
}

const auditNames: Record<string, string> = { update_store_shipping_cost: 'Custo real da transportadora corrigido', save_product: 'Produto guardado', delete_review: 'Avaliação apagada', save_lot: 'Lote guardado', confirm_lot_received: 'Receção do lote confirmada', correct_lot_receipt: 'Receção do lote anulada', delete_lot: 'Lote apagado', sync_product: 'Stock sincronizado', correct_legacy_sale: 'Correção de saída histórica', repair_fulfillment_history: 'Histórico de stock reparado', confirm_cashback_received: 'Cashback recebido', create_preorder: 'Pré-reserva criada', create_order_draft: 'Pedido iniciado pelo cliente', checkout_order_confirmed: 'Encomenda confirmada pelo cliente', checkout_stock_deducted: 'Stock abatido por encomenda', fulfill_order_stock: 'Stock validado na expedição', confirm_preorder_deposit: 'Sinal de pré-reserva registado', confirm_preorder_balance: 'Saldo de pré-reserva registado', cancel_preorder: 'Pré-reserva cancelada', cancel_preorder_customer: 'Pré-reserva cancelada pelo cliente', cancel_item: 'Cancelamento parcial pedido pelo cliente', request_return: 'Devolução pedida pelo cliente', delete_cancelled_order: 'Encomenda cancelada apagada', set_status: 'Estado da encomenda alterado', update_tracking: 'Rastreio atualizado', review_request: 'Pedido revisto', recover_telegram_order: 'Pedido Telegram recuperado', create_manual_order: 'Encomenda manual criada', fulfill_order: 'Entrega ou expedição confirmada', save_coupon: 'Cupão guardado', update_ticket: 'Ticket atualizado', update_request: 'Pedido de produto atualizado', update_import_status: 'Importação atualizada', save_import: 'Importação guardada', delete_import: 'Importação apagada', adjust_points: 'AllPoints ajustados', update_client_quota: 'Quota de ofertas atualizada', recalculate_client_loyalty: 'Fidelização recalculada', merge_client_accounts: 'Contas de cliente fundidas', save_category: 'Categoria guardada', delete_category: 'Categoria apagada', send_marketing_push: 'Notificação enviada', notify_stock_waitlist_push: 'Avisos da lista de espera enviados', close_stock_waitlist: 'Lista de espera fechada', review_catalog_content: 'Fichas de catálogo revistas' };
const auditLabel = (action?: string) => action === 'update_shipping_address' ? 'Morada da encomenda corrigida' : action === 'delete_store_review' ? 'Avaliação da loja removida' : action === 'expire_cart_reservations' ? 'Reserva de carrinho expirada automaticamente' : action === 'edit_preorder'
  ? 'Pré-reserva alterada pelo cliente'
  : action === 'correct_fulfillment_serials'
    ? 'S/N da encomenda corrigidos'
    : action === 'correct_fulfillment_serials_stock'
      ? 'S/N corrigidos no lote'
      : auditNames[action ?? ''] ?? 'Ação administrativa';
const auditOperation = (entry: AdminAuditEntry) => entry.operation === 'CRIADO' || entry.operation === 'APAGADO' || entry.operation === 'ALTERADO' ? entry.operation : 'REGISTO';
const auditFieldLabels: Record<string, string> = { name: 'Nome', category: 'Categoria', price: 'Preço', originalPrice: 'Preço anterior', image: 'Foto principal', images: 'Galeria de fotografias', description: 'Descrição', features: 'Características', specs: 'Detalhes técnicos', variants: 'Opções/variantes', quantityBought: 'Quantidade comprada', quantitySold: 'Quantidade vendida', unidadesRepostas: 'Unidades repostas', vendasHistoricasSemReferenciaAntes: 'Vendas antigas sem referência', motivo: 'Motivo', units: 'Unidades e S/N', receiptStatus: 'Estado da receção', cashbackStatus: 'Estado do cashback', cashbackValue: 'Valor de cashback', cashbackPaidDate: 'Data de pagamento do cashback', stock: 'Stock publicado', status: 'Estado', trackingNumber: 'Rastreio', preorder: 'Pré-reserva', isActive: 'Ativo', value: 'Valor', order: 'Posição' };
const auditFieldLabel = (field?: string) => auditFieldLabels[field ?? ''] ?? String(field ?? 'Registo').replace(/([a-z])([A-Z])/g, '$1 $2');
function formatAuditDate(value: AdminAuditEntry['createdAt']) {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : typeof value.toDate === 'function' ? value.toDate() : new Date(Number(value.seconds ?? 0) * 1000);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short', timeStyle: 'short' }).format(date) : '—';
}
