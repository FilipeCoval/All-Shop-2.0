import { AlertTriangle, BellRing, Boxes, ChevronDown, History, ShieldCheck, Sparkles, UsersRound, Wrench } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { AdminOrder, AdminUser, StockGroup } from './adminTypes';
import { adminMutationsAvailable, testTelegramNotification } from './adminMutations';

export function AdvancedToolsDisclosure({ children, initiallyOpen = false, description = 'Correções excecionais. Não fazem parte do trabalho normal.' }: { children: ReactNode; initiallyOpen?: boolean; description?: string }) {
  const [open, setOpen] = useState(initiallyOpen);
  return <details className="advanced-tools-disclosure" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><Wrench aria-hidden="true" /><span><strong>Ferramentas avançadas</strong><small>{description}</small></span><ChevronDown aria-hidden="true" /></summary>
    <div className="advanced-tools-content">{children}</div>
  </details>;
}

export function AdminAdvancedTools({ groups, orders, users, reviewingCatalog, onRecoverTelegram, onReviewCatalog, onStock, onOrder, onClient }: {
  groups: StockGroup[]; orders: AdminOrder[]; users: AdminUser[]; reviewingCatalog: boolean;
  onRecoverTelegram: () => void; onReviewCatalog: () => void;
  onStock: (group: StockGroup) => void; onOrder: (order: AdminOrder) => void; onClient: (client: AdminUser) => void;
}) {
  const [productId, setProductId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [clientId, setClientId] = useState('');
  const [telegramOrderId, setTelegramOrderId] = useState('');
  const [telegramBusy, setTelegramBusy] = useState(false);
  const [telegramResult, setTelegramResult] = useState<{ ok: boolean; message: string } | null>(null);
  const sendTelegramTest = async () => {
    if (telegramBusy) return;
    setTelegramBusy(true); setTelegramResult(null);
    try {
      await testTelegramNotification(telegramOrderId);
      setTelegramResult({ ok: true, message: 'Teste aceite pelo Telegram. Verifica agora se recebeste o alerta e se tocou.' });
    } catch (error) {
      setTelegramResult({ ok: false, message: error instanceof Error ? error.message : 'Não foi possível enviar o teste.' });
    } finally { setTelegramBusy(false); }
  };
  const group = groups.find(item => String(item.productId) === productId);
  const order = orders.find(item => item.id === orderId);
  const client = users.find(item => item.id === clientId);
  return <section className="advanced-tools-workspace" aria-label="Ferramentas avançadas">
    <div className="advanced-tools-notice"><ShieldCheck aria-hidden="true" /><div><strong>Recuperação e manutenção, apenas quando necessárias</strong><p>Abrir esta área não executa nenhuma correção. Escolha primeiro o registo certo e confirme a ação no respetivo formulário. Encomendas, pagamentos, expedição e receção de stock continuam nas áreas habituais.</p></div></div>
    <div className="advanced-tools-grid">
      <article className="advanced-tool-card"><History aria-hidden="true" /><h2>Recuperar pedido do Telegram</h2><p>Recriar manualmente um pedido antigo que não ficou registado. Não lê mensagens nem confirma pagamentos.</p><small><AlertTriangle aria-hidden="true" /> Confirme a venda com o cliente. Uma mensagem do Telegram, por si só, não prova que existe uma encomenda real.</small><button type="button" className="secondary-button" onClick={onRecoverTelegram}>Abrir recuperação Telegram</button></article>
      <article className="advanced-tool-card"><BellRing aria-hidden="true" /><h2>Testar notificações do Telegram</h2><p>Envia um aviso de teste ao chat All-Shop, com som solicitado. Podes usar uma encomenda existente para confirmar também as variantes.</p><small>Não cria encomendas, não altera stock e não inclui dados pessoais de clientes.</small><label>Artigos para testar<select aria-label="Encomenda para testar o Telegram" value={telegramOrderId} disabled={telegramBusy} onChange={(event) => setTelegramOrderId(event.target.value)}><option value="">Exemplo fictício</option>{orders.filter(order => /^#?AS-\d{6,12}$/.test(order.id)).map(order => <option key={order.id} value={order.id}>#{order.id.replace(/^#/, '')} · {order.status}</option>)}</select></label>{telegramResult && <p role={telegramResult.ok ? 'status' : 'alert'} className={telegramResult.ok ? 'form-success' : 'form-error'}>{telegramResult.message}</p>}<button type="button" className="secondary-button" disabled={!adminMutationsAvailable || telegramBusy} onClick={() => void sendTelegramTest()}>{telegramBusy ? 'A enviar teste…' : 'Enviar notificação de teste'}</button></article>
      <article className="advanced-tool-card"><Sparkles aria-hidden="true" /><h2>Revisão em lote do catálogo</h2><p>Aplicar a revisão preparada às descrições, destaques e especificações. Para editar apenas um produto, use «Gerir» em Produtos e stock.</p><small>Não altera preços, stock nem fotografias. Continua a pedir confirmação antes de aplicar.</small><button type="button" className="secondary-button" disabled={reviewingCatalog} onClick={onReviewCatalog}>{reviewingCatalog ? 'A rever…' : 'Rever fichas do catálogo'}</button></article>
      <article className="advanced-tool-card"><Boxes aria-hidden="true" /><h2>Correções de stock e lotes antigos</h2><p>Sincronizar um valor desatualizado ou classificar lotes sem variante. A reposição de vendas históricas fica nas ferramentas avançadas do lote.</p><label>Produto<select aria-label="Produto" value={productId} onChange={event => setProductId(event.target.value)}><option value="">Escolher produto…</option>{groups.map(item => <option key={item.productId} value={String(item.productId)}>{item.name}</option>)}</select></label><button type="button" className="secondary-button" disabled={!group} onClick={() => group && onStock(group)}>Abrir ferramentas de stock</button></article>
      <article className="advanced-tool-card"><Wrench aria-hidden="true" /><h2>Correções de encomendas</h2><p>Corrigir S/N já expedidos, libertar escolhas automáticas antigas ou remover um pedido cancelado criado por engano. Cada opção só aparece quando aplicável.</p><label>Encomenda<select aria-label="Encomenda" value={orderId} onChange={event => setOrderId(event.target.value)}><option value="">Escolher encomenda…</option>{orders.map(item => <option key={item.id} value={item.id}>#{item.id.replace(/^#/, '')} · {item.shippingInfo?.name || 'Cliente'} · {item.status}</option>)}</select></label><button type="button" className="secondary-button" disabled={!order} onClick={() => order && onOrder(order)}>Abrir ferramentas da encomenda</button></article>
      <article className="advanced-tool-card"><UsersRound aria-hidden="true" /><h2>Correções de contas de clientes</h2><p>Recalcular fidelização, ajustar AllPoints com motivo ou fundir uma conta duplicada. A quota de ofertas mantém-se na gestão normal do cliente.</p><label>Cliente<select aria-label="Cliente" value={clientId} onChange={event => setClientId(event.target.value)}><option value="">Escolher cliente…</option>{users.filter(item => !item.isMerged).map(item => <option key={item.id} value={item.id}>{item.name || 'Cliente'} · {item.email || item.id}</option>)}</select></label><button type="button" className="secondary-button" disabled={!client} onClick={() => client && onClient(client)}>Abrir ferramentas do cliente</button></article>
    </div>
  </section>;
}
