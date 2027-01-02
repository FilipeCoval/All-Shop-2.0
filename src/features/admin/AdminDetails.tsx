import '../../styles/adminInventoryLots.css';
import { AlertTriangle, CalendarDays, CheckCircle2, CreditCard, Mail, MapPin, Package, Phone, Printer, RefreshCw, Save, Trash2, Truck, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { orderShippingCosts, parseShippingCost } from '../../domain/orderShippingCost';
import { updateOrderStoreShippingCost } from './adminMutations';
import type { AdminOrder, InventoryLot, OrderStatus, StockGroup } from './adminTypes';
import type { Product } from '../../types/domain';
import { adminMutationsAvailable, confirmFixedOrderColor, cancelPreorder, classifyLegacyInventoryLots, confirmInventoryLotReceived, confirmPreorderBalance, confirmPreorderDeposit, deleteCancelledOrder, linkOrderToCustomerAccount, reviewOrderRequest, setOrderStatus, syncProductStock, updateOrderTracking, updateOrderShippingAddress } from './adminMutations';
import { canConfirmOrderColor, fixedFilamentColor, isFilament, orderItemOptionLabel, storedItemColor } from '../../domain/filamentColor';
import { lotFilterChoices, lotSupplierChoice, lotVariantChoice, matchesLotOriginAndVariant } from '../../domain/inventoryLotFilters';
import { canEditOrderAddress } from '../../domain/orderAddress';
import { OrderFulfillmentPanel } from './OrderFulfillmentPanel';
import { inventoryLotIncomingQuantity, inventoryLotPhysicalQuantity, inventoryLotSoldQuantity, isInventoryLotInTransit } from '../../domain/inventoryReceipt';
import { calculateOrderProductValuation } from '../../domain/orderProductValuation';
import { buildShippingLabelDocument } from './shippingLabel';
import { isPreorderStatusManaged } from './preorderRouting';
import { amendmentBlocksDispatch } from '../../domain/orderAmendment';
import { LOGO_URL, STORE_NAME } from '../../../constants';
import { STORE_ADDRESS } from '../../../storeAddress';
import { AfterSalesPanel } from './AfterSalesPanel';
import { afterSalesTotals, currentAfterSalesSerial, type AfterSalesCase } from '../../domain/afterSales';
import { AdvancedToolsDisclosure } from './AdminAdvancedTools';

const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const date = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'medium', timeStyle: 'short' });
const formatDate = (value?: string) => {
  const parsed = value ? new Date(value) : null;
  return parsed && Number.isFinite(parsed.getTime()) ? date.format(parsed) : '—';
};

export function AdminDetails({ order, stock, lots, orders, products, afterSales = [], onClose, onChanged, onOpenOrder, onEditLot, advancedTools = false }: { advancedTools?: boolean; order: AdminOrder | null; stock: StockGroup | null; lots: InventoryLot[]; orders: AdminOrder[]; products: Product[]; afterSales?: AfterSalesCase[]; onClose: () => void; onChanged: () => Promise<void>; onOpenOrder: (order: AdminOrder) => void; onEditLot: (lot: StockGroup['lotItems'][number]) => void }) {
  const open = Boolean(order || stock);
  return <>
    <button className={`drawer-backdrop ${open ? 'visible' : ''}`} onClick={onClose} aria-label="Fechar detalhes" />
    <aside className={`admin-detail-drawer ${open ? 'open' : ''}`} aria-hidden={!open}>
      <header><div><p className="eyebrow">Detalhes</p><h2>{order ? `Encomenda #${order.id.replace(/^#/, '')}` : stock?.name}</h2></div><button className="icon-button" onClick={onClose}><X /></button></header>
      {order && <OrderDetail key={order.id} advancedTools={advancedTools} order={order} lots={lots} products={products} cases={afterSales.filter((item) => item.orderId === order.id.replace(/^#/, ''))} onChanged={onChanged} onDeleted={onClose} />}
      {stock && <StockDetail key={String(stock.productId)} advancedTools={advancedTools} group={stock} product={products.find((product) => product.id === Number(stock.productId))} orders={orders} onChanged={onChanged} onOpenOrder={onOpenOrder} onEditLot={onEditLot} />}
    </aside>
  </>;
}

const ORDER_STATUSES: OrderStatus[] = ['A confirmar', 'Pendente', 'Processamento', 'Pago', 'Enviado', 'Entregue', 'Cancelado', 'Reclamação', 'Devolvido', 'Levantamento em Loja'];

function OrderDetail({ order, lots, products, cases, onChanged, onDeleted, advancedTools }: { advancedTools: boolean; order: AdminOrder; lots: InventoryLot[]; products: Product[]; cases: AfterSalesCase[]; onChanged: () => Promise<void>; onDeleted: () => void }) {
  const customer = order.shippingInfo;
  const fulfillmentComplete = order.fulfillmentStatus === 'COMPLETED' || ['Enviado', 'Entregue'].includes(order.status);
  const terminal = ['Cancelado', 'Devolvido'].includes(order.status);
  const awaitingConfirmation = order.awaitingCustomerConfirmation === true || order.status === 'A confirmar';
  const displayedItems = order.packages?.length
    ? order.packages.flatMap((pkg, packageIndex) => (pkg.items ?? []).map((item) => ({ item, packageIndex })))
    : (order.items ?? []).map((item) => ({ item, packageIndex: -1 }));
  const pendingColors = canConfirmOrderColor(order) ? [...new Map(displayedItems.flatMap(({ item }) => {
    if (item.isCustom || !item.productId || !isFilament(item.name) || storedItemColor(item)) return [];
    const product = products.find(candidate => candidate.id === Number(item.productId));
    const color = fixedFilamentColor(product);
    return product && color ? [[product.id, { product, color }] as const] : [];
  })).values()] : [];
  const displayedQuantity = displayedItems.reduce((sum, entry) => sum + Math.max(0, Number(entry.item.quantity ?? 0)), 0);
  const baseline = cases[0]?.baseline;
  const productRevenue = baseline?.revenue ?? Math.max(0, Number(order.subtotal ?? (order.items ?? []).reduce((sum, item) => sum + Number(item.price ?? 0) * Number(item.quantity ?? 1), 0)) - Number(order.discountValue ?? 0));
  const valuation = calculateOrderProductValuation(order, lots);
  const cashbackReceived = valuation.cashbackReceived;
  const netProductCost = baseline?.productCost ?? valuation.netCost;
  const pickup = customer?.deliveryMethod === 'Pickup' || order.status === 'Levantamento em Loja';
  const shippingLabelReady = !pickup && Boolean(customer?.name && customer?.street && customer?.zip && customer?.city);
  const estimatedWeight = (order.items ?? []).reduce((sum, item) => {
    const product = products.find((candidate) => candidate.id === Number(item.productId));
    return sum + Math.max(0, Number(product?.weight ?? 0)) * Math.max(0, Number(item.quantity ?? 0));
  }, 0);
  const {customer:customerShipping,carrier:storeShipping,expense:currentShippingExpense} = orderShippingCosts(order, productRevenue);
  const shippingExpense = baseline && !order.storeShippingCostRevision ? baseline.shippingExpense : currentShippingExpense;
  const profit = netProductCost == null ? null : productRevenue - netProductCost - shippingExpense;
  const afterSalesTotal = afterSalesTotals(cases);
  const baseProfit = baseline && !order.storeShippingCostRevision ? baseline.profit : profit;
  const pendingRequest = order.cancellationRequest?.status === 'Pendente' ? { label: 'Cancelamento', ...order.cancellationRequest } : order.returnRequest?.status === 'Pendente' ? { label: 'Devolução', ...order.returnRequest } : null;
  const preorder = order.preorder?.kind === 'PREORDER' ? order.preorder : null;
  const preorderReadyForFulfillment = !preorder || preorder.status === 'BALANCE_RECEIVED' || preorder.status === 'FULFILLED';
  const preorderControlsStatus = isPreorderStatusManaged(order);
  const [status, setStatus] = useState<OrderStatus>(order.status);
  const [tracking, setTracking] = useState(order.trackingNumber ?? '');
  const [packageTrackings, setPackageTrackings] = useState<string[]>(() => (order.packages ?? []).map((pkg) => pkg.trackingNumber ?? ''));
  const [accountEmail, setAccountEmail] = useState(customer?.email ?? '');
  const [accountLinked, setAccountLinked] = useState(Boolean(order.userId));
  const [editingAddress, setEditingAddress] = useState(false);
  const [address, setAddress] = useState({ name: customer?.name ?? '', phone: customer?.phone ?? '', street: customer?.street ?? '', doorNumber: customer?.doorNumber ?? '', addressExtra: customer?.addressExtra ?? '', zip: customer?.zip ?? '', city: customer?.city ?? '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingShippingCost,setEditingShippingCost]=useState(false);
  const [shippingCostDraft,setShippingCostDraft]=useState('');
  const [shippingRevision,setShippingRevision]=useState(0);
  const shippingSavePending=useRef(false);
  const saveShippingCost=async(event:React.FormEvent)=>{
    event.preventDefault();
    if(shippingSavePending.current)return;
    const cents=parseShippingCost(shippingCostDraft);
    if(cents===null){setError('Indique um custo válido, por exemplo 8,50.');return;}
    shippingSavePending.current=true;setBusy(true);setError(null);setMessage(null);
    try{
      const result=await updateOrderStoreShippingCost(order.id,cents,shippingRevision);
      await onChanged();
      setEditingShippingCost(false);
      setMessage(result.requiresReview?'Custo real dos portes atualizado. As recompensas anteriores foram revertidas; confirme novamente a fidelização.':'Custo real dos portes atualizado. Relatórios e fidelização usam o valor corrigido.');
    }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível guardar. O valor continua no formulário.');}
    finally{shippingSavePending.current=false;setBusy(false);}
  };

  useEffect(() => { setStatus(order.status); setTracking(order.trackingNumber ?? ''); setPackageTrackings((order.packages ?? []).map((pkg) => pkg.trackingNumber ?? '')); setAccountEmail(customer?.email ?? ''); setAccountLinked(Boolean(order.userId)); setAddress({ name: customer?.name ?? '', phone: customer?.phone ?? '', street: customer?.street ?? '', doorNumber: customer?.doorNumber ?? '', addressExtra: customer?.addressExtra ?? '', zip: customer?.zip ?? '', city: customer?.city ?? '' }); }, [order, customer?.email]);

  const run = async (operation: () => Promise<unknown>, success: string, afterSuccess?: () => void) => {
    setBusy(true); setError(null); setMessage(null);
    try { await operation(); setMessage(success); await onChanged(); afterSuccess?.(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível guardar.'); }
    finally { setBusy(false); }
  };

  const changeStatus = () => {
    if (terminal) return;
    if (status === 'Cancelado' && !window.confirm('Cancelar esta encomenda e repor o stock?')) return;
    void run(() => setOrderStatus(order.id, status), `Estado alterado para ${status}.`);
  };

  const linkCustomerAccount = () => {
    const email = accountEmail.trim().toLowerCase();
    if (!email) { setError('Indique o e-mail que o cliente usa para iniciar sessão.'); return; }
    void run(async () => {
      await linkOrderToCustomerAccount(order.id, email);
      setAccountLinked(true);
    }, 'Encomenda associada à conta. Na próxima abertura da Área de Cliente, a compra será apresentada.');
  };

  const cancelCurrentPreorder = () => {
    if (!window.confirm('Cancelar esta pré-reserva e libertar a vaga? Confirme o reembolso com o cliente, se o sinal já tiver sido recebido.')) return;
    void run(() => cancelPreorder(order.id), 'Pré-reserva cancelada e vaga libertada.');
  };

  const cancelAwaitingConfirmation = () => {
    if (!window.confirm('Cancelar esta encomenda que ficou “A confirmar”? Não houve pagamento nem baixa de stock.')) return;
    void run(() => setOrderStatus(order.id, 'Cancelado'), 'Encomenda cancelada e removida dos pedidos ativos.');
  };

  const confirmAwaitingConfirmation = () => {
    if (!window.confirm('Confirmar manualmente esta encomenda? Confirme apenas depois de validar a mensagem e o pagamento com o cliente. A encomenda passará a “Processamento” e a quantidade ficará reservada para preparação.')) return;
    void run(() => setOrderStatus(order.id, 'Processamento', true), 'Encomenda confirmada manualmente e passada a processamento.');
  };

  const deleteCurrentCancelledOrder = () => {
    if (order.status !== 'Cancelado') return;
    const reference = order.id.replace(/^#/, '');
    if (!window.confirm(`Apagar definitivamente a encomenda #${reference}? Esta ação não pode ser anulada.`)) return;
    void run(() => deleteCancelledOrder(order.id), 'Encomenda cancelada apagada definitivamente.', onDeleted);
  };

  const printShippingLabel = () => {
    if (!shippingLabelReady) {
      setError('Faltam os dados de envio do destinatário para imprimir a etiqueta.');
      return;
    }
    const printWindow = window.open('', '_blank', 'width=900,height=720');
    if (!printWindow) {
      setError('O navegador bloqueou a janela de impressão. Autorize pop-ups para a All-Shop e tente novamente.');
      return;
    }
    const label = buildShippingLabelDocument(order, { storeName: STORE_NAME, senderName: STORE_ADDRESS.senderName, street: STORE_ADDRESS.street, zip: STORE_ADDRESS.zip, city: STORE_ADDRESS.city, country: STORE_ADDRESS.country, logoUrl: LOGO_URL }, estimatedWeight);
    printWindow.document.open();
    printWindow.document.write(label);
    printWindow.document.close();
  };

  return <div className="detail-body">
    <div className="detail-status"><span className={`status status-${order.status.toLocaleLowerCase('pt').replace(/\s/g, '-')}`}>{order.status}</span><strong>{euro.format(Number(order.total ?? 0))}</strong></div>
    <DetailSection title={order.status === 'Entregue' ? 'Resultado desta encomenda' : 'Resultado previsto'}>
      {profit == null ? <><p className="order-financial-pending">O custo final é confirmado quando a encomenda é expedida/levantada. Depois de entregue, este resumo passa a refletir o valor usado nos relatórios.</p><div className="order-financials">{!pickup && <span><small className="shipping-cost-heading">Portes suportados{!editingShippingCost&&<button type="button" className="icon-button shipping-cost-pencil" aria-label="Editar custo real dos portes" disabled={busy||!adminMutationsAvailable} onClick={()=>{setShippingCostDraft(storeShipping.toFixed(2).replace('.',','));setShippingRevision(order.storeShippingCostRevision??0);setError(null);setMessage(null);setEditingShippingCost(true);}}><Pencil size={16}/></button>}</small><strong>{euro.format(shippingExpense)}</strong></span>}</div></> : <><div className="order-financials"><span><small>Receita dos artigos</small><strong>{euro.format(productRevenue)}</strong></span><span><small>Custo dos produtos</small><strong>{euro.format(netProductCost ?? 0)}</strong></span>{!pickup && <span><small className="shipping-cost-heading">Portes suportados{!editingShippingCost&&<button type="button" className="icon-button shipping-cost-pencil" aria-label="Editar custo real dos portes" disabled={busy||!adminMutationsAvailable} onClick={()=>{setShippingCostDraft(storeShipping.toFixed(2).replace('.',','));setShippingRevision(order.storeShippingCostRevision??0);setError(null);setMessage(null);setEditingShippingCost(true);}}><Pencil size={16}/></button>}</small><strong>{euro.format(shippingExpense)}</strong></span>}<span className={profit < 0 ? 'negative' : ''}><small>Lucro líquido</small><strong>{euro.format(profit)}</strong></span></div>{cashbackReceived > 0 && <p className="order-financial-note">Inclui {euro.format(cashbackReceived)} de cashback já recebido.</p>}{order.status !== 'Entregue' && <p className="order-financial-note">Este é o valor previsto; entra no relatório financeiro quando a encomenda for marcada como entregue.</p>}</>}
      {!pickup&&editingShippingCost&&<form onSubmit={saveShippingCost} className="shipping-cost-editor"><label htmlFor="order-real-shipping-cost">Total pago à transportadora (€)<input id="order-real-shipping-cost" type="text" inputMode="decimal" autoComplete="off" value={shippingCostDraft} disabled={busy} onChange={event=>setShippingCostDraft(event.target.value)} aria-describedby="order-real-shipping-help" /></label><p id="order-real-shipping-help" className="field-help">Indique o custo total deste envio, não apenas a diferença. Portes cobrados ao cliente: {euro.format(customerShipping)} (mantêm-se). Recompensas já confirmadas exigem nova conferência após a correção.</p><div className="admin-form-row"><button type="submit" className="save-button" disabled={busy}><Save size={16}/>{busy?'A guardar…':'Guardar custo real'}</button><button type="button" className="save-button secondary" disabled={busy} onClick={()=>setEditingShippingCost(false)}>Cancelar</button></div></form>}
    </DetailSection>
    {cases.length > 0 && <DetailSection title="Resultado após devoluções e trocas"><div className="order-financials"><span><small>Resultado base atualizado</small><strong>{euro.format(baseProfit ?? 0)}</strong></span><span><small>Ajustamentos confirmados</small><strong>{euro.format(afterSalesTotal.confirmed)}</strong></span><span><small>Resultado acumulado</small><strong>{euro.format((baseProfit ?? 0) + afterSalesTotal.confirmed)}</strong></span></div><p className="field-help">Por receber: {euro.format(afterSalesTotal.pendingCredits)} · Custos pendentes: {euro.format(afterSalesTotal.pendingCosts)}. Valores pendentes não entram no resultado confirmado.</p></DetailSection>}
    {(fulfillmentComplete || cases.length > 0) && <AfterSalesPanel order={order} cases={cases} lots={lots} onChanged={onChanged} />}
    {preorder && <DetailSection title="Pré-reserva · gestão do pagamento">
      <div className="preorder-admin-card">
        <div>
          <span className={`status status-${preorder.status?.toLocaleLowerCase().replace(/_/g, '-')}`}>{preorder.status === 'DEPOSIT_PENDING' ? 'Aguarda sinal' : preorder.status === 'DEPOSIT_RECEIVED' ? 'Sinal recebido' : preorder.status === 'BALANCE_RECEIVED' ? 'Saldo recebido' : preorder.status === 'FULFILLED' ? 'Concluída' : preorder.status === 'EXPIRED' ? 'Expirada' : 'Cancelada'}</span>
          <p><CalendarDays /> Previsão de expedição: <strong>{formatDate(preorder.estimatedDispatchDate)}</strong></p>
          {preorder.messageConfirmedAt && <p><CheckCircle2 /> Mensagem confirmada pelo cliente via <strong>{preorder.messagePlatform === 'TELEGRAM' ? 'Telegram' : 'WhatsApp'}</strong> em {formatDate(preorder.messageConfirmedAt)}.</p>}
          {preorder.messagePending && <p><AlertTriangle /> Pedido guardado; o cliente ainda não confirmou o envio da mensagem. Se já a recebeu, pode acompanhar o pagamento aqui. Registe o sinal apenas depois de receber o dinheiro.</p>}
          {preorder.depositDeadlineAt && preorder.status === 'DEPOSIT_PENDING' && <p><AlertTriangle /> Sinal até: <strong>{formatDate(preorder.depositDeadlineAt)}</strong></p>}
        </div>
        <div className="preorder-payment-summary"><span><small>Sinal (50%)</small><strong>{euro.format(Number(preorder.depositDue ?? 0))}</strong></span><span><small>Saldo</small><strong>{euro.format(Number(preorder.balanceDue ?? 0))}</strong></span></div>
        <div className="preorder-admin-actions">
          {preorder.status === 'DEPOSIT_PENDING' && <button className="save-button" disabled={!adminMutationsAvailable || busy} onClick={() => void run(() => confirmPreorderDeposit(order.id), 'Sinal de 50% registado.')}><CreditCard /> Registar sinal</button>}
          {preorder.status === 'DEPOSIT_RECEIVED' && <button className="save-button" disabled={!adminMutationsAvailable || busy} onClick={() => void run(() => confirmPreorderBalance(order.id), 'Saldo registado. Pode preparar a expedição quando houver stock.')}><CreditCard /> Registar saldo</button>}
          {!['CANCELLED', 'EXPIRED', 'FULFILLED'].includes(preorder.status ?? '') && <button className="danger-button" disabled={!adminMutationsAvailable || busy} onClick={cancelCurrentPreorder}>Cancelar e libertar vaga</button>}
        </div>
        {!preorderReadyForFulfillment && <p className="order-financial-note">O estado é controlado pelos botões acima: primeiro registe o sinal, depois o saldo. A baixa por S/N só fica disponível depois de ambos.</p>}
      </div>
    </DetailSection>}
    {pendingRequest && <section className="request-alert"><AlertTriangle /><div><strong>Pedido de {pendingRequest.label} pendente</strong><p>{pendingRequest.reason ?? 'Sem motivo indicado.'}</p></div></section>}
    {awaitingConfirmation && !preorder && <section className="request-alert"><AlertTriangle /><div><strong>Aguarda confirmação do cliente</strong><p>A mensagem foi preparada/enviada pelo cliente, mas ainda não há pagamento nem baixa de stock. A encomenda só passa a processamento quando o cliente a confirma.</p></div></section>}
    {pendingColors.length > 0 && <DetailSection title="Confirmar cor dos artigos">
      <p className="field-help">Esta encomenda não guardou a cor. Confirme se a cor da ficha corresponde ao artigo encomendado. Não altera o stock, a variante ou os S/N.</p>
      {pendingColors.map(({ product, color }) => <div key={product.id} className="admin-form-row"><span>{product.name} · Cor da ficha: {color}</span><button type="button" className="secondary-button" disabled={busy || !adminMutationsAvailable} onClick={() => void run(() => confirmFixedOrderColor(order.id, product.id, color), 'Cor registada na encomenda.')}>Confirmar cor: {color}</button></div>)}
    </DetailSection>}
    {!terminal && !awaitingConfirmation && preorderReadyForFulfillment && !amendmentBlocksDispatch(order) && <DetailSection title="Baixa e expedição"><OrderFulfillmentPanel advancedTools={advancedTools} order={order} lots={lots} onChanged={onChanged} /></DetailSection>}
    <DetailSection title="Gestão da encomenda">
      {order.amendmentPayment && <section className="request-alert"><AlertTriangle/><div><strong>Encomenda alterada pelo cliente ({order.amendmentRevision})</strong><p>Já pago: {euro.format(order.amendmentPayment.paidAmount)} · Por pagar: {euro.format(order.amendmentPayment.due)}</p>{order.amendmentPayment.due > 0 && <><p>{amendmentBlocksDispatch(order) ? 'A expedição está bloqueada até confirmar a receção do pagamento.' : 'Pagamento por cobrança: cobrar o saldo indicado na entrega.'}</p><button className="save-button" disabled={busy || !adminMutationsAvailable || terminal} onClick={() => { if (window.confirm(`Confirmar que recebeu os ${euro.format(order.amendmentPayment!.due)} em falta?`)) void run(() => setOrderStatus(order.id, 'Pago'), 'Pagamento confirmado.'); }}>Confirmar pagamento em falta</button></>}{order.amendmentPayment.refundDue > 0 && <p>A devolver ao cliente: {euro.format(order.amendmentPayment.refundDue)}. O reembolso não é automático.</p>}</div></section>}
{awaitingConfirmation && !preorder && <div className="request-alert"><AlertTriangle /><div><strong>Encomenda pendente de confirmação</strong><p>Não houve confirmação final nem reserva de stock. Se já validou o cliente e o pagamento, pode confirmá-la manualmente; se foi engano, pode encerrá-la sem alterar o inventário.</p><div className="review-actions"><button className="save-button" type="button" disabled={!adminMutationsAvailable || busy} onClick={confirmAwaitingConfirmation}><CheckCircle2 /> Confirmar e passar a processamento</button><button className="danger-button" type="button" disabled={!adminMutationsAvailable || busy} onClick={cancelAwaitingConfirmation}><X /> Cancelar e limpar encomenda</button></div></div></div>}
<div className="admin-form-row"><label>Estado<select value={status} onChange={(event) => setStatus(event.target.value as OrderStatus)} disabled={!adminMutationsAvailable || busy || terminal || awaitingConfirmation || preorderControlsStatus}>{ORDER_STATUSES.map((item) => <option key={item} disabled={(!fulfillmentComplete && (item === 'Enviado' || item === 'Entregue')) || (Boolean(order.afterSalesCount) && !['Enviado', 'Entregue'].includes(item))}>{item}</option>)}</select></label><button className="save-button" onClick={changeStatus} disabled={!adminMutationsAvailable || busy || terminal || awaitingConfirmation || preorderControlsStatus || status === order.status}><Save /> Guardar estado</button>{preorderControlsStatus && <small className="field-help">O estado é atualizado pelos controlos da pré-reserva e pela expedição validada.</small>}{preorder && !preorderControlsStatus && <small className="field-help">A pré-reserva está concluída. Esta encomenda segue agora a gestão normal.</small>}</div>
      {order.packages?.length ? <div className="admin-form-row"><div className="package-tracking-fields">{order.packages.map((pkg, index) => <label key={pkg.id || index}>Rastreio do volume {index + 1}<input value={packageTrackings[index] ?? ''} onChange={(event) => setPackageTrackings((current) => current.map((value, itemIndex) => itemIndex === index ? event.target.value : value))} disabled={!adminMutationsAvailable || busy || terminal || awaitingConfirmation} placeholder="Código de rastreio" /></label>)}</div><button className="save-button secondary" onClick={() => void run(() => updateOrderTracking(order.id, '', packageTrackings), 'Rastreios atualizados.')} disabled={!adminMutationsAvailable || busy || terminal || awaitingConfirmation || packageTrackings.every((value, index) => value === (order.packages?.[index]?.trackingNumber ?? ''))}><Save /> Guardar rastreios</button></div> : <div className="admin-form-row"><label>Rastreio<input value={tracking} onChange={(event) => setTracking(event.target.value)} disabled={!adminMutationsAvailable || busy || terminal || awaitingConfirmation} placeholder="Código de rastreio" /></label><button className="save-button secondary" onClick={() => void run(() => updateOrderTracking(order.id, tracking), 'Rastreio atualizado.')} disabled={!adminMutationsAvailable || busy || terminal || awaitingConfirmation || tracking === (order.trackingNumber ?? '')}><Save /> Guardar rastreio</button></div>}
      {pendingRequest && <div className="review-actions"><button disabled={!adminMutationsAvailable || busy} onClick={() => void run(() => reviewOrderRequest(order.id, pendingRequest.label === 'Cancelamento' ? 'cancellation' : 'return', 'approve'), 'Pedido aprovado.')}>Aprovar pedido</button><button disabled={!adminMutationsAvailable || busy} onClick={() => void run(() => reviewOrderRequest(order.id, pendingRequest.label === 'Cancelamento' ? 'cancellation' : 'return', 'reject'), 'Pedido recusado.')}>Recusar</button></div>}
      {order.status === 'Cancelado' && <AdvancedToolsDisclosure initiallyOpen={advancedTools} description="Remover apenas testes ou encomendas canceladas criadas por engano."><div className="cancelled-order-delete"><div><strong>Apagar encomenda cancelada</strong><p>Use apenas para testes ou pedidos criados por engano. A encomenda será removida da dashboard e da Área de Cliente; o stock não será alterado.</p></div><button className="danger-button" type="button" disabled={!adminMutationsAvailable || busy} onClick={deleteCurrentCancelledOrder}><Trash2 /> Apagar definitivamente</button></div></AdvancedToolsDisclosure>}
      {message && <p className="form-success">{message}</p>}{error && <p className="form-error">{error}</p>}
    </DetailSection>
    <DetailSection title="Cliente"><div className="contact-list"><span><Mail />{customer?.email ?? '—'}</span><span><Phone />{customer?.phone ?? '—'}</span><span><MapPin />{customer?.deliveryMethod === 'Pickup' ? 'Levantamento em loja' : [customer?.street, customer?.doorNumber, customer?.zip, customer?.city].filter(Boolean).join(', ') || '—'}</span></div>{canEditOrderAddress(order) && <div className="account-link-panel"><div><strong>Morada desta encomenda</strong><p>Pode corrigir os dados até à expedição. A morada guardada no perfil do cliente não muda.</p></div>{editingAddress ? <form onSubmit={(event) => { event.preventDefault(); void run(() => updateOrderShippingAddress(order.id, address), 'Morada de envio corrigida.', () => setEditingAddress(false)); }}><div className="admin-form-row">{([['name', 'Destinatário'], ['phone', 'Telemóvel'], ['street', 'Rua'], ['doorNumber', 'N.º de porta'], ['addressExtra', 'Andar / fração'], ['zip', 'Código postal'], ['city', 'Localidade']] as const).map(([key, label]) => <label key={key}>{label}<input required={key !== 'addressExtra'} value={address[key]} onChange={(event) => setAddress((current) => ({ ...current, [key]: event.target.value }))} /></label>)}</div><div className="admin-form-row"><button className="save-button" type="submit" disabled={!adminMutationsAvailable || busy}><Save /> Guardar morada</button><button className="save-button secondary" type="button" onClick={() => setEditingAddress(false)}>Cancelar</button></div></form> : <button className="save-button secondary" type="button" onClick={() => setEditingAddress(true)}><MapPin /> Corrigir morada</button>}</div>}{accountLinked ? <p className="account-link-status"><CheckCircle2 /> Compra associada a uma conta de cliente.</p> : <div className="account-link-panel"><div><strong>Associar à conta do cliente</strong><p>Use o e-mail com que o cliente inicia sessão. Isto apenas liga a encomenda; não mexe no stock, valor ou estado.</p></div><div className="admin-form-row"><label>E-mail da conta<input type="email" value={accountEmail} onChange={(event) => setAccountEmail(event.target.value)} disabled={!adminMutationsAvailable || busy} placeholder="cliente@email.pt" /></label><button className="save-button secondary" type="button" onClick={linkCustomerAccount} disabled={!adminMutationsAvailable || busy || !accountEmail.trim()}><Save /> Associar conta</button></div></div>}</DetailSection>
<DetailSection title={`Artigos (${displayedQuantity})`}><div className="detail-items">{displayedItems.map(({ item, packageIndex }, index) => { const serials = item.serialNumbers?.length ? item.serialNumbers : item.unitIds ?? []; return <article key={`${packageIndex}:${item.productId}:${item.selectedVariant}:${index}`}><div>{item.image ? <img src={item.image} alt="" /> : <span className="item-placeholder"><Package /></span>}</div><span><strong>{item.quantity ?? 0}× {item.name ?? `Produto ${item.productId ?? ''}`}</strong><small>{packageIndex >= 0 ? `Volume ${packageIndex + 1} · ` : ''}{orderItemOptionLabel(item)}</small>{serials.length > 0 && <span className="item-serials"><b>S/N</b>{serials.map((serial, unitIndex) => { const current = currentAfterSalesSerial(serial, index, unitIndex, order.afterSalesUnits); return <code key={serial}>{current === serial ? serial : current ? current + ' (substitui ' + serial + ')' : serial + ' · devolução / fora do cliente'}</code>; })}</span>}</span><b>{euro.format(Number(item.price ?? 0) * Number(item.quantity ?? 0))}</b></article>; })}</div></DetailSection>
    <DetailSection title="Entrega e pagamento"><div className="contact-list"><span><Truck />{customer?.deliveryMethod === 'Pickup' ? 'Levantamento' : 'Envio'} · {customer?.paymentMethod ?? '—'}</span>{order.packages?.length ? order.packages.map((pkg, index) => <span key={pkg.id || index}><Package />Volume {index + 1}: {pkg.trackingNumber || 'rastreio por indicar'}</span>) : order.trackingNumber && <span><Package />Rastreio: {order.trackingNumber}</span>}</div>{!pickup && <div className="shipping-label-actions"><div><strong>Etiqueta de envio All-Shop</strong><small>{order.packages?.length ? `Serão impressas ${order.packages.length} etiquetas, uma por volume.` : 'Inclui remetente, destinatário, referência e rastreio.'}</small></div><button className="save-button secondary" type="button" onClick={printShippingLabel} disabled={!shippingLabelReady}><Printer /> Imprimir etiqueta</button>{!shippingLabelReady && <p>Faltam dados de morada para criar a etiqueta.</p>}</div>}</DetailSection>
    <DetailSection title="Histórico"><div className="timeline">{(order.statusHistory ?? []).slice().reverse().map((entry, index) => <div key={`${entry.date}:${index}`}><i /><span><strong>{entry.status ?? 'Atualização'}</strong><small>{formatDate(entry.date)}{entry.notes ? ` · ${entry.notes}` : ''}</small></span></div>)}</div></DetailSection>
    {!adminMutationsAvailable && <div className="safe-action-note">Os botões ficam disponíveis na versão Vercel de testes, onde existe um servidor protegido.</div>}
  </div>;
}

type StockLotFilter = 'all' | 'available' | 'incoming' | 'sold' | 'empty';

function StockDetail({ group, product, orders, onChanged, onOpenOrder, onEditLot, advancedTools }: { advancedTools: boolean; group: StockGroup; product?: Product; orders: AdminOrder[]; onChanged: () => Promise<void>; onOpenOrder: (order: AdminOrder) => void; onEditLot: (lot: StockGroup['lotItems'][number]) => void }) {
  const [syncing, setSyncing] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const [legacyVariant, setLegacyVariant] = useState('');
  const [receivingLotId, setReceivingLotId] = useState<string | null>(null);
  const [lotFilter, setLotFilter] = useState<StockLotFilter>('all');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [variantFilter, setVariantFilter] = useState('all');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const publicProductId = Number(group.productId);
  const storeNeedsSync = Number.isInteger(publicProductId) && publicProductId > 0 && group.published !== group.available;
  const availableUnitMismatches = group.lotItems.map((lot) => {
    const availableUnits = (lot.units ?? []).filter((unit) => String(unit.status ?? '').toUpperCase() === 'AVAILABLE').length;
    const physical = inventoryLotPhysicalQuantity(lot);
    return { lot, availableUnits, physical, excess: Math.max(0, availableUnits - physical) };
  }).filter((item) => item.excess > 0);
  const legacyLots = group.lotItems.filter((lot) => !String(lot.variant ?? '').trim());
  const catalogVariants = product?.variants ?? [];
  const fixedColor = fixedFilamentColor(product);
  const lotMatchesFilter = (lot: InventoryLot, filter: StockLotFilter) => {
    if (filter === 'available') return !isInventoryLotInTransit(lot) && inventoryLotPhysicalQuantity(lot) > 0;
    if (filter === 'incoming') return isInventoryLotInTransit(lot) && inventoryLotIncomingQuantity(lot) > 0;
    if (filter === 'sold') return inventoryLotSoldQuantity(lot) > 0;
    if (filter === 'empty') return !isInventoryLotInTransit(lot) && inventoryLotPhysicalQuantity(lot) === 0;
    return true;
  };
  const supplierChoices = lotFilterChoices(group.lotItems, lotSupplierChoice);
  const variantChoices = lotFilterChoices(group.lotItems, lotVariantChoice).map(choice => fixedColor && choice.label === 'Sem variante' ? { ...choice, label: 'Cor fixa: ' + fixedColor } : choice);
  const originAndVariantLots = group.lotItems.filter((lot) => matchesLotOriginAndVariant(lot, supplierFilter, variantFilter));
  const filteredLotItems = originAndVariantLots.filter((lot) => lotMatchesFilter(lot, lotFilter));
  const hasLotFilters = lotFilter !== 'all' || supplierFilter !== 'all' || variantFilter !== 'all';
  const resetLotFilters = () => { setLotFilter('all'); setSupplierFilter('all'); setVariantFilter('all'); };
  const lotFilters: Array<{ value: StockLotFilter; label: string }> = [
    { value: 'all', label: 'Todos' },
    { value: 'available', label: 'Disponíveis' },
    { value: 'incoming', label: 'A caminho' },
    { value: 'sold', label: 'Com vendas' },
    { value: 'empty', label: 'Sem stock' },
  ];

  useEffect(() => {
    setMessage(null);
    setError(null);
    setLegacyVariant('');
    resetLotFilters();
  }, [group.productId]);

  const syncStore = async () => {
    setSyncing(true);
    setMessage(null);
    setError(null);
    try {
      await syncProductStock(publicProductId);
      await onChanged();
      setMessage(`Loja sincronizada: ${group.available} ${group.available === 1 ? 'unidade disponível' : 'unidades disponíveis'}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível sincronizar o stock da loja.');
    } finally {
      setSyncing(false);
    }
  };

  const receiveLot = async (lot: InventoryLot) => {
    if (!lot.publicProductId || !window.confirm(`Confirmar que recebeu ${lot.quantityBought} unidade(s) de “${lot.name}”?`)) return;
    setReceivingLotId(lot.id); setMessage(null); setError(null);
    try {
      await confirmInventoryLotReceived(lot.id, lot.publicProductId);
      await onChanged();
      setMessage('Receção confirmada. O stock da loja foi recalculado automaticamente.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível confirmar a receção do lote.');
    } finally {
      setReceivingLotId(null);
    }
  };

  const classifyLegacyLots = async () => {
    if (!legacyVariant || !legacyLots.length || !Number.isInteger(publicProductId) || publicProductId <= 0) return;
    if (!window.confirm(`Classificar definitivamente ${legacyLots.length} lote(s) antigo(s) de “${group.name}” como “${legacyVariant}”? Os S/N, vendas, quantidades, custos e histórico serão preservados.`)) return;
    setClassifying(true); setMessage(null); setError(null);
    try {
      const result = await classifyLegacyInventoryLots(publicProductId, legacyVariant) as { updatedLots?: number };
      await onChanged();
      setMessage(`${Number(result.updatedLots ?? legacyLots.length)} lote(s) classificado(s) como “${legacyVariant}”. O stock de cada versão foi recalculado.`);
      setLegacyVariant('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível classificar os lotes antigos.');
    } finally {
      setClassifying(false);
    }
  };

  return <div className="detail-body">
    <div className="stock-detail-kpis"><span><small>Físico</small><strong>{group.physical}</strong></span><span><small>A caminho</small><strong>{group.incoming}</strong></span><span><small>Reservado</small><strong>{group.reserved}</strong></span><span><small>Disponível</small><strong>{group.available}</strong></span><span><small>Loja</small><strong>{group.published}</strong></span></div>
    {group.warnings.length > 0 && <section className="request-alert stock-data-warning"><AlertTriangle /><div><strong>Dados a verificar</strong>{group.warnings.map((warning) => <p key={warning}>{warning}</p>)}{availableUnitMismatches.length > 0 && <div className="stock-warning-lot-actions">{availableUnitMismatches.map(({ lot, availableUnits, physical, excess }) => <button type="button" key={lot.id} onClick={() => onEditLot(lot)}><span><strong>Rever S/N do lote {lot.variant || 'sem variante'}</strong><small>{lot.supplierName || 'Fornecedor não indicado'} · {availableUnits} S/N disponíveis para {physical} unidade(s) física(s)</small></span><b>Corrigir {excess} S/N</b></button>)}</div>}</div></section>}
    <AdvancedToolsDisclosure initiallyOpen={advancedTools} description="Sincronizar a loja ou classificar lotes antigos sem variante.">
    {!storeNeedsSync && !(legacyLots.length > 0 && catalogVariants.length > 0) && <p className="field-help">Não são necessárias correções de sincronização ou classificação neste produto.</p>}
    {legacyLots.length > 0 && catalogVariants.length > 0 && <section className="legacy-variant-panel">
      <div><strong>Classificar stock antigo</strong><p>{legacyLots.length} lote(s) ainda estão “Sem variante”. Escolha a versão correta uma única vez; nenhum S/N, venda, quantidade, custo ou histórico será alterado.</p></div>
      <div className="legacy-variant-actions"><select aria-label="Versão dos lotes antigos" value={legacyVariant} onChange={(event) => setLegacyVariant(event.target.value)}><option value="">Escolher versão</option>{catalogVariants.map((variant) => <option key={variant.name} value={variant.name}>{variant.name}</option>)}</select><button className="save-button" type="button" onClick={() => void classifyLegacyLots()} disabled={!adminMutationsAvailable || classifying || !legacyVariant}>{classifying ? 'A classificar…' : `Aplicar aos ${legacyLots.length} lotes`}</button></div>
    </section>}
    {storeNeedsSync && <section className="stock-sync-panel">
      <div><strong>O catálogo está desatualizado</strong><p>Esta ação publica o valor calculado pelos lotes e reservas. Não altera nem apaga S/N.</p></div>
      <button className="save-button" type="button" onClick={() => void syncStore()} disabled={!adminMutationsAvailable || syncing}>
        <RefreshCw className={syncing ? 'spin' : ''} /> {syncing ? 'A sincronizar…' : 'Sincronizar loja'}
      </button>
    </section>}
    </AdvancedToolsDisclosure>
    {message && <p className="form-success" role="status">{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <DetailSection title={!hasLotFilters ? `Lotes (${group.lots})` : `Lotes (${filteredLotItems.length} de ${group.lots})`}>
      <div className="lot-origin-filters">
        <label>Loja / fornecedor<select value={supplierFilter} onChange={(event) => setSupplierFilter(event.target.value)}><option value="all">Todas as lojas</option>{supplierChoices.map((choice) => <option key={choice.key} value={choice.key}>{choice.label}</option>)}</select></label>
        <label>Opção / cor<select value={variantFilter} onChange={(event) => setVariantFilter(event.target.value)}><option value="all">Todas as opções</option>{variantChoices.map((choice) => <option key={choice.key} value={choice.key}>{choice.label}</option>)}</select></label>
        {hasLotFilters && <button className="table-action" type="button" onClick={resetLotFilters}>Limpar filtros</button>}
      </div>
      <div className="lot-filters" aria-label="Filtrar lotes por estado">{lotFilters.map((filter) => <button key={filter.value} type="button" className={lotFilter === filter.value ? 'active' : ''} aria-pressed={lotFilter === filter.value} onClick={() => setLotFilter(filter.value)}>{filter.label}<span>{originAndVariantLots.filter((lot) => lotMatchesFilter(lot, filter.value)).length}</span></button>)}</div>
      {filteredLotItems.length === 0 && <p className="lot-filter-empty">Não existem lotes que correspondam aos filtros selecionados.</p>}
      <div className="lot-list">{filteredLotItems.map((lot) => {
      const inTransit = isInventoryLotInTransit(lot);
      const soldQuantity = inventoryLotSoldQuantity(lot);
      const linkedSales = (lot.units ?? []).filter((unit) => String(unit.status ?? '').toUpperCase() === 'SOLD' && String(unit.soldToOrder ?? '').trim());
      const salesWithoutReference = Math.max(0, soldQuantity - linkedSales.length);
      const orderFor = (value: unknown) => orders.find((item) => item.id.replace(/^#/, '') === String(value ?? '').replace(/^#/, '').trim());
      return <article key={lot.id} className={inTransit ? 'lot-in-transit' : ''}><header><span><strong>{lot.variant || (fixedColor ? 'Cor fixa: ' + fixedColor : 'Sem variante')}</strong><small>{lot.supplierName || 'Fornecedor não indicado'}</small></span><div className="lot-heading-actions"><b className={inTransit ? 'incoming' : ''}>{inTransit ? `${inventoryLotIncomingQuantity(lot)} a caminho` : `${inventoryLotPhysicalQuantity(lot)} disponíveis fisicamente`}</b>{inTransit && <button className="receive-lot-button compact" onClick={() => void receiveLot(lot)} disabled={!adminMutationsAvailable || receivingLotId !== null}><CheckCircle2 /> {receivingLotId === lot.id ? 'A confirmar…' : 'Confirmar receção'}</button>}<button className="table-action" onClick={() => onEditLot(lot)}>Editar</button></div></header><div><span><CalendarDays />Compra: {lot.purchaseDate ? formatDate(lot.purchaseDate) : 'sem data'}</span>{inTransit && <span><Truck />Previsão: {lot.expectedArrivalDate ? formatDate(lot.expectedArrivalDate) : 'não indicada'}</span>}<span>Comprado: {lot.quantityBought}</span><span>Em encomendas: {soldQuantity}</span><span>Unidades: {lot.units?.length ?? 0}</span></div>{soldQuantity > 0 && <div className="lot-sale-trace"><strong>Rasto das vendas</strong>{linkedSales.map((unit, index) => { const saleOrder = orderFor(unit.soldToOrder); const reference = String(unit.soldToOrder ?? '').replace(/^#/, '').trim(); return saleOrder ? <button type="button" key={`${reference}:${index}`} onClick={() => onOpenOrder(saleOrder)}>S/N {String(unit.serialNumber || unit.internalLabel || unit.id || 'por indicar')} · #{reference} · {saleOrder.shippingInfo?.deliveryMethod === 'Pickup' ? 'Levantamento' : 'Envio'} · {saleOrder.status}</button> : <span key={`${reference}:${index}`}>S/N {String(unit.serialNumber || unit.internalLabel || unit.id || 'por indicar')} · encomenda #{reference}</span>; })}{salesWithoutReference > 0 && <p>{salesWithoutReference} venda{salesWithoutReference === 1 ? '' : 's'} antiga(s) sem encomenda/S/N associado. Esta quantidade já estava abatida antes deste controlo; não pode ser alterada no lote.</p>}</div>}<small className="lot-id">Lote {lot.id}</small></article>;
    })}</div></DetailSection>
    <div className="safe-action-note">Criar, editar e apagar lotes será feito pelo servidor com sincronização automática da loja.</div>
  </div>;
}

function DetailSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="detail-section"><h3>{title}</h3>{children}</section>;
}
