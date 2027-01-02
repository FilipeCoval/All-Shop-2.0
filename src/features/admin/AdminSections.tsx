import { variantLabel } from '../../domain/variantLabel';
import { orderShippingCosts } from '../../domain/orderShippingCost';
import { fixedFilamentColor } from '../../domain/filamentColor';
import '../../styles/adminInventoryLots.css';
import { useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, CalendarDays, CheckCircle2, CircleDollarSign, Clock3, PackagePlus, PackageSearch, Pencil, Plus, ShoppingBag, Sparkles, TrendingUp, UsersRound } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Product } from '../../types/domain';
import type { AdminCoupon, AdminOrder, AdminUser, ImportShipment, ProductRequest, StockGroup, StoreCategory, SupportTicket } from './adminTypes';
import { calculateOrderProductValuation } from '../../domain/orderProductValuation';
import { normalizeProductAvailabilityMode } from '../../domain/productAvailability';
import { catalogContentIssues } from '../../domain/catalogContentHealth';
import { defaultProductFilters, selectProductList, type ProductFilters } from './productListView';
import { buildReportTimeline, type ReportTimelinePoint } from './reportTimeline';
import { afterSalesPeriod, afterSalesImpact, afterSalesTotals, AFTER_SALES_MONEY_LABELS, AFTER_SALES_STATES, type AfterSalesCase } from '../../domain/afterSales';

const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const shortDate = new Intl.DateTimeFormat('pt-PT', { dateStyle: 'short' });
const safeDate = (value?: string | { seconds?: number; toDate?: () => Date }) => {
  if (!value) return '—';
  const parsed = typeof value === 'string' ? new Date(value) : typeof value.toDate === 'function' ? value.toDate() : new Date(Number(value.seconds ?? 0) * 1000);
  return Number.isFinite(parsed.getTime()) ? shortDate.format(parsed) : '—';
};
const statusClass = (status = '') => `status status-${status.toLocaleLowerCase('pt').replace(/\s/g, '-')}`;
const availabilityLabel = (product: Product) => ({ AUTO: 'Automático', AVAILABLE: 'Disponível', COMING_SOON: 'Em breve', OUT_OF_STOCK: 'Esgotado' }[normalizeProductAvailabilityMode(product)]);

function ReportTimelineTooltip({ active, payload }: {
  active?: boolean;
  payload?: Array<{ payload?: ReportTimelinePoint }>;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return <div className="report-chart-tooltip">
    <strong>{point.label}</strong>
    <span><i className="revenue-dot" /> Receita <b>{euro.format(point.revenue)}</b></span>
    <span><i className={point.profit < 0 ? 'loss-dot' : 'profit-dot'} /> Lucro <b>{euro.format(point.profit)}</b></span>
    <small>{point.orders} encomenda{point.orders === 1 ? '' : 's'} entregue{point.orders === 1 ? '' : 's'}</small>
  </div>;
}

export function ProductsSection({ products, groups, search, onClearSearch, onCreateProduct, onEditProduct, onCreateLot, onOpenStock }: {
  products: Product[];
  groups: StockGroup[];
  search: string;
  onClearSearch?: () => void;
  onCreateProduct: () => void;
  onEditProduct: (product: Product) => void;
  onCreateLot: (productId?: number) => void;
  onOpenStock: (group: StockGroup) => void;
}) {
  const [filters, setFilters] = useState<ProductFilters>(defaultProductFilters);
  const visible = useMemo(() => selectProductList(products, groups, search, filters), [products, groups, search, filters]);
  const categories = [...new Set([...products.map(product => product.category).filter(Boolean), ...(filters.category ? [filters.category] : [])])].sort((a,b) => a.localeCompare(b,'pt'));
  const clearFilters = () => { setFilters(defaultProductFilters); onClearSearch?.(); };
  const groupFor = (product: Product) => groups.find((group) => group.productId === product.id);
  const available = groups.reduce((sum, group) => sum + group.available, 0);
  const incoming = groups.reduce((sum, group) => sum + group.incoming, 0);
  const attention = groups.filter((group) => group.warnings.length).length;
  const contentAttention = products.filter((product) => catalogContentIssues(product).length).length;
  return <div className="products-workspace">
    <section className="products-summary">
      <div><small>Produtos</small><strong>{products.length}</strong><span>{products.filter((item) => !item.isPrivate).length} publicados</span></div>
      <div><small>Disponível / a caminho</small><strong>{available} <em>+ {incoming}</em></strong><span>{available} para venda · {incoming} por receber</span></div>
      <div className={attention || contentAttention ? 'needs-attention' : ''}><small>A verificar</small><strong>{attention + contentAttention}</strong><span>{attention ? `${attention} no inventário · ${contentAttention} no conteúdo` : contentAttention ? `${contentAttention} fichas de produto a melhorar` : 'inventário e conteúdo consistentes'}</span></div>
      <div className="products-primary-actions"><button onClick={onCreateProduct}><Plus /> Novo produto</button><button onClick={() => onCreateLot()}><PackagePlus /> Entrada de stock</button></div>
    </section>
    <TableCard title="Produtos e inventário" description="Preço, descrição, variantes e lotes organizados por produto — sem caminhos duplicados." count={`${visible.length} de ${products.length} produtos`} toolbar={<div className="product-list-filters" aria-label="Filtros de produtos">
      <label>Stock<select aria-label="Stock" value={filters.stock} onChange={event => setFilters({...filters, stock: event.target.value as ProductFilters['stock']})}>
        <option value="all">Todo o stock</option><option value="free">Com unidades livres</option><option value="empty">Esgotados — sem unidades livres</option><option value="reserved">Com reservas</option><option value="incoming">Com stock a caminho</option>
      </select></label>
      <label>Visibilidade<select aria-label="Visibilidade" value={filters.visibility} onChange={event => setFilters({...filters, visibility: event.target.value as ProductFilters['visibility']})}>
        <option value="all">Públicos e privados</option><option value="public">Só públicos</option><option value="private">Só privados</option>
      </select></label>
      <label>Categoria<select aria-label="Categoria" value={filters.category} onChange={event => setFilters({...filters, category: event.target.value})}><option value="">Todas as categorias</option>{categories.map(category => <option key={category} value={category}>{category}</option>)}</select></label>
      <label>Ordenar por<select aria-label="Ordenar por" value={filters.sort} onChange={event => setFilters({...filters, sort: event.target.value as ProductFilters['sort']})}>
        <option value="name-asc">Nome: A–Z</option><option value="name-desc">Nome: Z–A</option><option value="free-asc">Livre: menor primeiro</option><option value="free-desc">Livre: maior primeiro</option><option value="reserved-desc">Reservas: maior primeiro</option><option value="incoming-desc">A caminho: maior primeiro</option><option value="price-asc">Preço: menor primeiro</option><option value="price-desc">Preço: maior primeiro</option>
      </select></label>
      <div className="product-list-filter-footer"><p role="status">A mostrar {visible.length} de {products.length} produtos{search.trim() ? ` · pesquisa: “${search.trim()}”` : ''}.</p><button type="button" className="table-action" onClick={clearFilters}>Limpar filtros e pesquisa</button><small>“Esgotados” inclui produtos com Livre a zero, mesmo que tenham reservas ou unidades a caminho.</small></div>
    </div>}>
      <table className="products-table"><colgroup><col className="product-col" /><col className="price-col" /><col className="number-col" /><col className="number-col" /><col className="number-col" /><col className="incoming-col" /><col className="state-col" /><col className="actions-col" /></colgroup><thead><tr><th>Produto</th><th>Preço e opções</th><th>Físico</th><th>Reserva</th><th>Livre</th><th className="stock-incoming" scope="col" title="Unidades compradas em lotes ainda por receber">A caminho</th><th>Estado</th><th>Ações</th></tr></thead>
        <tbody>{visible.map((product) => { const group = groupFor(product); const contentIssues = catalogContentIssues(product); return <tr key={product.id}>
          <td><div className="product-cell"><img src={product.image} alt="" /><span><strong>{product.name}</strong><small>{product.category} · ID {product.id}</small>{contentIssues.length ? <button type="button" className="catalog-content-warning" onClick={() => onEditProduct(product)} title={contentIssues.map((issue) => issue.label).join('\n')}>{contentIssues.length} melhoria{contentIssues.length === 1 ? '' : 's'} no conteúdo</button> : <em className="catalog-content-ok">Conteúdo completo</em>}</span></div></td>
          <td><strong>{euro.format(product.price)}</strong><small>{product.variants?.length ? `${product.variants.length} opções: ${product.variants.map(variantLabel).join(' · ')}` : fixedFilamentColor(product) ? 'Cor fixa: ' + fixedFilamentColor(product) : 'Sem variantes'}</small></td>
          <td>{group?.physical ?? 0}</td><td>{group?.reserved ?? 0}</td><td><b className="number-good">{group?.available ?? 0}</b></td><td className="stock-incoming"><b className={(group?.incoming ?? 0) > 0 ? 'number-incoming' : 'number-incoming-empty'}>{group?.incoming ?? 0}</b></td>
          <td>{group?.warnings.length ? <button className="warning-pill workspace-status" onClick={() => group && onOpenStock(group)} title={group.warnings.join('\n')}><AlertTriangle /> Verificar</button> : <span className={product.isPrivate ? 'neutral-pill' : normalizeProductAvailabilityMode(product) === 'OUT_OF_STOCK' ? 'warning-pill' : 'ok-pill'}>{product.isPrivate ? 'Privado' : availabilityLabel(product)}</span>}</td>
          <td><div className="product-row-actions"><button onClick={() => onEditProduct(product)} title="Gerir produto"><Pencil /> Gerir</button><button onClick={() => onCreateLot(product.id)} title="Adicionar lote"><PackagePlus /> Lote</button>{group && <button onClick={() => onOpenStock(group)} title="Ver stock"><PackageSearch /> Stock</button>}</div></td>
        </tr>; })}{!visible.length && <tr className="product-list-empty"><td colSpan={8}>Não existem produtos com estes filtros. Altera os filtros ou limpa a pesquisa.</td></tr>}</tbody>
      </table>
    </TableCard>
  </div>;
}

export function CatalogSection({ products, search, onCreate, onEdit }: { products: Product[]; search: string; onCreate: () => void; onEdit: (product: Product) => void }) {
  const visible = products.filter((product) => `${product.name} ${product.category}`.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')));
  return <TableCard title="Catálogo da loja" description="Conteúdo público, preços, variantes e estado de publicação." count={`${visible.length} produtos`} action={<button className="heading-action" onClick={onCreate}>Novo produto</button>}>
    <table><thead><tr><th>Produto</th><th>Categoria</th><th>Preço</th><th>Variantes</th><th>Stock publicado</th><th>Visibilidade</th><th></th></tr></thead>
      <tbody>{visible.map((product) => <tr key={product.id}>
        <td><div className="product-cell"><img src={product.image} alt="" /><span><strong>{product.name}</strong><small>ID {product.id}</small></span></div></td>
        <td>{product.category}</td><td><strong>{euro.format(product.price)}</strong></td>
        <td>{product.variants?.length ?? 0}</td><td>{product.variants?.length ? product.variants.reduce((sum, item) => sum + Number(item.stock ?? 0), 0) : product.stock}</td>
        <td><span className={product.isPrivate || normalizeProductAvailabilityMode(product) === 'OUT_OF_STOCK' ? 'warning-pill' : 'ok-pill'}>{product.isPrivate ? 'Privado' : availabilityLabel(product)}</span></td><td><button className="table-action" onClick={() => onEdit(product)}>Editar</button></td>
      </tr>)}</tbody>
    </table>
  </TableCard>;
}

export function StockSection({ groups, search, onOpen, onCreate }: { groups: StockGroup[]; search: string; onOpen: (group: StockGroup) => void; onCreate: () => void }) {
  const visible = groups.filter((group) => group.name.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')));
  return <TableCard title="Produtos e inventário" description="O físico vem dos lotes; o disponível desconta reservas ativas." count={`${visible.length} produtos`} action={<button className="heading-action" onClick={onCreate}>Novo lote</button>}>
    <table><thead><tr><th>Produto</th><th>Lotes</th><th>Físico</th><th>Reservado</th><th>Disponível</th><th>Loja</th><th>Estado</th><th></th></tr></thead>
      <tbody>{visible.map((group) => <tr key={`${group.productId}:${group.name}`}>
        <td><strong>{group.name}</strong><small>{group.variants.length ? group.variants.join(' · ') : 'Sem variantes'}</small></td>
        <td>{group.lots}</td><td>{group.physical}</td><td>{group.reserved}</td><td><b className="number-good">{group.available}</b></td><td>{group.published}</td>
        <td>{group.warnings.length ? <span className="warning-pill" title={group.warnings.join('\n')}><AlertTriangle /> Verificar</span> : <span className="ok-pill"><CheckCircle2 /> Certo</span>}</td><td><button className="table-action" onClick={() => onOpen(group)}>Abrir</button></td>
      </tr>)}</tbody>
    </table>
  </TableCard>;
}

export function OrdersSection({ orders, search, onOpen }: { orders: AdminOrder[]; search: string; onOpen: (order: AdminOrder) => void }) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'pending' | 'reserved' | 'registered' | 'legacy'>('all');
  const [requestFilter, setRequestFilter] = useState<'all' | 'cancellation' | 'return'>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const now = new Date();
  const searchQuery = search.toLocaleLowerCase('pt');
  const statusOptions = Array.from(new Set(orders.map((order) => order.status).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'pt'));
  const activeOrders = orders.filter((order) => ['A confirmar', 'Pendente', 'Processamento', 'Pago'].includes(order.status)).length;
  const quantityReserved = (order: AdminOrder) => order.stockReservationMode === 'QUANTITY' && !order.stockDeducted && !order.stockReservationReleasedAt && order.status !== 'Cancelado';
  const stockPending = (order: AdminOrder) => order.stockDeducted === false && !quantityReserved(order) && !order.stockReservationReleasedAt && !order.awaitingCustomerConfirmation && !['A confirmar', 'Cancelado'].includes(order.status);
  const pendingStock = orders.filter(stockPending).length;
  const pendingRequests = orders.filter((order) => order.cancellationRequest?.status === 'Pendente' || order.returnRequest?.status === 'Pendente').length;
  const visible = orders.filter((order) => {
    const textMatches = `${order.id} ${order.shippingInfo?.name ?? ''} ${order.shippingInfo?.email ?? ''}`.toLocaleLowerCase('pt').includes(searchQuery);
    const statusMatches = statusFilter === 'all' || (statusFilter === 'active' ? ['A confirmar', 'Pendente', 'Processamento', 'Pago'].includes(order.status) : order.status === statusFilter);
    const stockMatches = stockFilter === 'all' || (stockFilter === 'reserved' ? quantityReserved(order) : stockFilter === 'pending' ? stockPending(order) : stockFilter === 'registered' ? order.stockDeducted === true : typeof order.stockDeducted === 'undefined');
    const requestMatches = requestFilter === 'all' || (requestFilter === 'cancellation' ? order.cancellationRequest?.status === 'Pendente' : order.returnRequest?.status === 'Pendente');
    const date = order.date ? new Date(order.date) : null;
    const dateMatches = dateFilter === 'all' || (date && Number.isFinite(date.getTime()) && (dateFilter === 'today'
      ? date.toDateString() === now.toDateString()
      : dateFilter === 'week'
        ? date.getTime() >= now.getTime() - 7 * 24 * 60 * 60 * 1000
        : date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth()));
    return textMatches && statusMatches && stockMatches && requestMatches && Boolean(dateMatches);
  });
  const filtersActive = statusFilter !== 'all' || stockFilter !== 'all' || requestFilter !== 'all' || dateFilter !== 'all';
  const resetFilters = () => { setStatusFilter('all'); setStockFilter('all'); setRequestFilter('all'); setDateFilter('all'); };
  return <TableCard title="Encomendas" description="Estados e stock serão alterados apenas pelo servidor protegido." count={`${visible.length} encomendas`}>
    <div className="orders-toolbar" aria-label="Filtros de encomendas">
      <label>Estado<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Todos os estados</option><option value="active">Por tratar ({activeOrders})</option>{statusOptions.map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
      <label>Stock<select value={stockFilter} onChange={(event) => setStockFilter(event.target.value as typeof stockFilter)}><option value="all">Todo o stock</option><option value="reserved">Quantidade reservada</option><option value="pending">Stock por acertar ({pendingStock})</option><option value="registered">Baixa registada</option><option value="legacy">Histórico antigo</option></select></label>
      <label>Pedido<select value={requestFilter} onChange={(event) => setRequestFilter(event.target.value as typeof requestFilter)}><option value="all">Todos os pedidos</option><option value="cancellation">Cancelamentos pendentes ({orders.filter((order) => order.cancellationRequest?.status === 'Pendente').length})</option><option value="return">Devoluções pendentes ({orders.filter((order) => order.returnRequest?.status === 'Pendente').length})</option></select></label>
      <label>Período<select value={dateFilter} onChange={(event) => setDateFilter(event.target.value as typeof dateFilter)}><option value="all">Todas as datas</option><option value="today">Hoje</option><option value="week">Últimos 7 dias</option><option value="month">Este mês</option></select></label>
      {filtersActive && <button type="button" className="orders-filter-reset" onClick={resetFilters}>Limpar filtros</button>}
      {pendingRequests > 0 && <span className="orders-filter-note">{pendingRequests} pedido{pendingRequests === 1 ? '' : 's'} a tratar</span>}
    </div>
    <table><thead><tr><th>Encomenda</th><th>Cliente</th><th>Data</th><th>Total</th><th>Estado</th><th>Stock</th><th>Pedidos</th><th></th></tr></thead>
      <tbody>{visible.map((order) => <tr key={order.id}>
        <td><strong>#{order.id.replace(/^#/, '')}</strong></td><td><strong>{order.shippingInfo?.name ?? 'Cliente'}</strong><small>{order.shippingInfo?.email ?? '—'}</small></td>
        <td>{safeDate(order.date)}</td><td><strong>{euro.format(Number(order.total ?? 0))}</strong>{order.amendmentRevision ? <small>Alterada ({order.amendmentRevision}){order.amendmentPayment?.due ? ` · por pagar ${euro.format(order.amendmentPayment.due)}` : ''}</small> : null}</td><td><span className={statusClass(order.status)}>{order.status}</span></td>
        <td>{order.status === 'Cancelado' && order.stockReservationReleasedAt ? 'Libertado' : order.awaitingCustomerConfirmation || order.status === 'A confirmar' ? 'Sem reserva' : order.stockDeducted === true ? 'Registado' : quantityReserved(order) ? 'Reservado · S/N por escolher' : order.stockDeducted === false ? 'Pendente' : 'Antigo'}</td>
        <td>{order.cancellationRequest?.status === 'Pendente' ? <span className="warning-pill">Cancelamento</span> : order.returnRequest?.status === 'Pendente' ? <span className="warning-pill">Devolução</span> : '—'}</td><td><button className="table-action" onClick={() => onOpen(order)}>Abrir</button></td>
      </tr>)}{visible.length === 0 && <tr><td className="orders-empty" colSpan={8}>Não existem encomendas com estes filtros.</td></tr>}</tbody>
    </table>
  </TableCard>;
}

export function ClientsSection({ users, search, onOpen }: { users: AdminUser[]; search: string; onOpen: (user: AdminUser) => void }) {
  const visible = users.filter((user) => !user.isMerged && `${user.name ?? ''} ${user.email ?? ''} ${user.phone ?? ''}`.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')));
  return <TableCard title="Clientes" description="Contas, pontos e histórico comercial." count={`${visible.length} clientes`}>
    <table><thead><tr><th>Cliente</th><th>Contacto</th><th>Nível</th><th>AllPoints</th><th>Total gasto</th><th>Tipo</th><th></th></tr></thead>
      <tbody>{visible.map((user) => <tr key={user.id}><td><strong>{user.name ?? 'Sem nome'}</strong><small>{user.email ?? '—'}</small></td><td>{user.phone ?? '—'}</td><td>{user.tier ?? 'Bronze'}</td><td>{Number(user.loyaltyPoints ?? 0)}</td><td>{euro.format(Number(user.totalSpent ?? 0))}</td><td>{user.isGuest ? 'Convidado' : 'Conta'}</td><td><button className="table-action" onClick={() => onOpen(user)}>Gerir</button></td></tr>)}</tbody>
    </table>
  </TableCard>;
}

export function CouponsSection({ coupons, products, search, onCreate, onEdit,campaignMode=false }: { campaignMode?:boolean; coupons: AdminCoupon[]; products: Product[]; search: string; onCreate: () => void; onEdit: (coupon: AdminCoupon) => void }) {
  const visible = coupons.filter((coupon) => String((coupon.code??'')+' '+(coupon.loyaltyCampaign?.title??'')).toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')));
  return <TableCard title={campaignMode?"Gestão de campanhas e recompensas":"Cupões"} description="Campanhas, utilização e limites." count={`${visible.length} cupões`} action={<button className="heading-action" onClick={onCreate}>{campaignMode?"Nova campanha":"Novo cupão"}</button>}>
    <table><thead><tr><th>Código</th><th>Desconto</th><th>Aplicação</th><th>Compra mínima</th><th>Utilizações</th><th>Estado</th><th></th></tr></thead>
      <tbody>{visible.map((coupon) => { const product = coupon.validProductId ? products.find((item) => Number(item.id) === Number(coupon.validProductId)) : null; return <tr key={coupon.id}><td><strong>{coupon.loyaltyCampaign?.title||coupon.code||'—'}</strong>{coupon.loyaltyCampaign&&<small>{coupon.code} · {coupon.loyaltyCampaign.minLevel}{coupon.loyaltyCampaign.exactLevel?'':'+'} · {coupon.loyaltyCampaign.perCustomerLimit} por cliente · {coupon.loyaltyCampaign.pointsCost||0} AllPoints<br/>{new Date(coupon.loyaltyCampaign.startsAt).toLocaleDateString('pt-PT')} – {new Date(coupon.loyaltyCampaign.endsAt).toLocaleDateString('pt-PT')}{coupon.loyaltyCampaign.earlyDays?` · Antecipação ${coupon.loyaltyCampaign.earlyDays} dias`:''}{coupon.loyaltyCampaign.category?' · '+coupon.loyaltyCampaign.category:''}</small>}</td><td>{coupon.type === 'PERCENTAGE' ? `${Number(coupon.value ?? 0)}%${coupon.maxDiscount ? ` (máx. ${euro.format(coupon.maxDiscount)})` : ''}` : euro.format(Number(coupon.value ?? 0))}</td><td>{product?.name ?? (coupon.validProductId ? `Produto ${coupon.validProductId}` : 'Toda a loja')}</td><td>{euro.format(Number(coupon.minPurchase ?? 0))}</td><td>{Number(coupon.usageCount ?? 0)}{coupon.maxUsages ? ` / ${coupon.maxUsages}` : ''}</td><td><span className={coupon.isActive ? 'ok-pill' : 'warning-pill'}>{coupon.isActive ? 'Ativo' : 'Inativo'}</span></td><td><button className="table-action" onClick={() => onEdit(coupon)}>Editar</button></td></tr>; })}</tbody>
    </table>
  </TableCard>;
}

export function SupportSection({ tickets, users = [], search, onTicket }: { tickets: SupportTicket[]; users?: AdminUser[]; search: string; onTicket: (ticket: SupportTicket) => void }) {
  const priorityMember=(ticket:SupportTicket)=>['Ouro','Platina','Diamante','Mestre'].includes(users.find(user=>user.id===ticket.userId&&!user.isGuest&&!user.isMerged)?.tier||'');
  const urgency=(ticket:SupportTicket)=>ticket.priority==='Alta'?2:ticket.priority==='Média'?1:0;
  const closed=(ticket:SupportTicket)=>['Resolvido','Fechado'].includes(ticket.status||'');
  const visibleTickets = tickets.filter((ticket) => `${ticket.subject ?? ''} ${ticket.customerName ?? ''} ${ticket.customerEmail ?? ''}`.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt'))).sort((a,b)=>Number(closed(a))-Number(closed(b))||urgency(b)-urgency(a)||Number(priorityMember(b))-Number(priorityMember(a)));
  return <div className="stacked-tables">
    <TableCard title="Suporte" description="Conversas e pedidos de assistência." count={`${visibleTickets.length} tickets`}><table><thead><tr><th>Assunto</th><th>Cliente</th><th>Categoria</th><th>Prioridade</th><th>Estado</th><th>Atualizado</th><th></th></tr></thead><tbody>{visibleTickets.map((ticket) => <tr key={ticket.id}><td><strong>{ticket.subject ?? 'Sem assunto'}</strong>{ticket.unreadAdmin && <small className="unread-note">Nova mensagem</small>}</td><td>{ticket.customerName ?? ticket.customerEmail ?? '—'}</td><td>{ticket.category ?? '—'}</td><td>{ticket.priority ?? '—'}{priorityMember(ticket)&&<small>Fidelização prioritária</small>}</td><td><span className={statusClass(ticket.status)}>{ticket.status ?? 'Aberto'}</span></td><td>{safeDate(ticket.updatedAt)}</td><td><button className="table-action" onClick={() => onTicket(ticket)}>Gerir</button></td></tr>)}</tbody></table></TableCard>
  </div>;
}

export function ProductRequestsSection({requests,search,onRequest}: {requests:ProductRequest[];search:string;onRequest:(request:ProductRequest)=>void}) {
  const visibleRequests = requests.filter((request) => `${request.productName ?? ''} ${request.userEmail ?? ''} ${request.category ?? ''} ${request.urgency ?? ''} ${request.budgetRange ?? ''}`.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')));
  return <TableCard title="Pedidos de produtos" description="Produtos procurados pelos clientes." count={`${visibleRequests.length} pedidos`}><table><thead><tr><th>Produto</th><th>Cliente</th><th>Categoria</th><th>Orçamento</th><th>Urgência</th><th>Estado</th><th>Data</th><th></th></tr></thead><tbody>{visibleRequests.map((request) => <tr key={request.id}><td><strong>{request.productName ?? '—'}</strong>{request.photos?.length ? <small>{request.photos.length} fotografia(s)</small> : null}</td><td>{request.userEmail ?? '—'}</td><td>{request.category ?? '—'}</td><td>{request.budgetRange ?? '—'}</td><td>{request.urgency ?? '—'}</td><td><span className={statusClass(request.status)}>{request.status ?? 'Análise'}</span>{request.userDecision && <small>Cliente: {request.userDecision}</small>}</td><td>{safeDate(request.createdAt)}</td><td><button className="table-action" onClick={() => onRequest(request)}>Gerir</button></td></tr>)}</tbody></table></TableCard>;
}

export function ImportsSection({ shipments, search, onOpen, onCreate }: { shipments: ImportShipment[]; search: string; onOpen: (shipment: ImportShipment) => void; onCreate: () => void }) {
  const visible = shipments.filter((shipment) => String(shipment.name ?? '').toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt')));
  const labels = { GATHERING: 'A reunir', SHIPPED: 'Enviado', RECEIVED: 'Recebido' };
  const totalUnits = shipments.flatMap((shipment) => shipment.orders ?? []).flatMap((order) => order.items ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);
  const pendingCashback = shipments.reduce((total, shipment) => total + (shipment.orders ?? []).flatMap((order) => order.items ?? []).filter((item) => item.cashbackStatus === 'PENDING' || (!item.cashbackStatus && Number(item.cashbackValue) > 0)).reduce((sum, item) => sum + Number(item.cashbackValue ?? 0) * Number(item.quantity ?? 1), 0), 0);
  return <div className="imports-workspace"><section className="imports-summary-row"><article><small>Importações ativas</small><strong>{shipments.filter((item) => item.status !== 'RECEIVED').length}</strong><span>{shipments.length} no histórico</span></article><article><small>Unidades registadas</small><strong>{totalUnits}</strong><span>em todas as importações</span></article><article><small>Cashback previsto</small><strong>{euro.format(pendingCashback)}</strong><span>ainda por receber</span></article><button onClick={onCreate}><PackagePlus /><span><strong>Nova importação</strong><small>Adicionar fornecedores e produtos</small></span></button></section>
    <TableCard title="Importações" description="Envios, encomendas, produtos, custos e cashback reunidos num só local." count={`${visible.length} envios`} action={<button className="heading-action" onClick={onCreate}>Nova importação</button>}>
      <table><thead><tr><th>Envio</th><th>Estado</th><th>Encomendas</th><th>Unidades</th><th>Transporte</th><th>Alfândega</th><th>Chegada</th><th></th></tr></thead>
        <tbody>{visible.map((shipment) => { const units = (shipment.orders ?? []).flatMap((order) => order.items ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0); return <tr key={shipment.id}><td><strong>{shipment.name ?? 'Sem nome'}</strong><small>{shipment.trackingNumber || `Criado em ${safeDate(shipment.createdAt)}`}</small></td><td><span className={statusClass(shipment.status)}>{shipment.status ? labels[shipment.status] : '—'}</span></td><td>{shipment.orders?.length ?? 0}</td><td>{units}</td><td>{euro.format(Number(shipment.agentShippingCost ?? 0))}</td><td>{euro.format(Number(shipment.customsCost ?? 0))}</td><td>{safeDate(shipment.estimatedArrival)}</td><td><button className="table-action" onClick={() => onOpen(shipment)}>Gerir</button></td></tr>; })}</tbody>
      </table>
    </TableCard>
  </div>;
}

export function ReportsSection({ orders, groups, users, categories, afterSales = [] }: { orders: AdminOrder[]; groups: StockGroup[]; users: AdminUser[]; categories: StoreCategory[]; afterSales?: AfterSalesCase[] }) {
  const validDates = [...orders.map((order) => order.date ? new Date(order.date) : null), ...afterSales.flatMap((item) => item.money.map((entry) => new Date(entry.date + 'T12:00:00')))].filter((date): date is Date => Boolean(date && Number.isFinite(date.getTime())));
  const years = [...new Set(validDates.map((date) => date.getFullYear()))].sort((a, b) => b - a);
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState<number | 'all'>(years.includes(currentYear) ? currentYear : (years[0] ?? currentYear));
  const [month, setMonth] = useState<number | 'all'>('all');
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  const report = useMemo(() => {
    const filtered = orders.filter((order) => {
      if (year === 'all') return true;
      if (!order.date) return false;
      const date = new Date(order.date);
      return Number.isFinite(date.getTime()) && date.getFullYear() === year && (month === 'all' || date.getMonth() === month);
    });
    const delivered = filtered.filter((order) => order.status === 'Entregue');
    const getProductRevenue = (order: AdminOrder) => {
      const itemsSubtotal = (order.items ?? []).reduce((sum, item) => sum + Number(item.price ?? 0) * Number(item.quantity ?? 1), 0);
      return Math.max(0, Number(order.subtotal ?? itemsSubtotal) - Number(order.discountValue ?? 0));
    };
    const getProductCost = (order: AdminOrder) => {
      const allLots = groups.flatMap((group) => group.lotItems);
      return calculateOrderProductValuation(order, allLots, true).netCost ?? 0;
    };
    const getFinancials = (order: AdminOrder) => {
      const preserved = afterSales.find((item) => item.orderId === order.id.replace(/^#/, ''))?.baseline;
      if (preserved) {
        if (!order.storeShippingCostRevision) return preserved;
        const shippingExpense = orderShippingCosts(order, preserved.revenue).expense;
        return {...preserved,shippingExpense,profit:preserved.revenue-preserved.productCost-shippingExpense};
      }
      const productRevenue = getProductRevenue(order);
      const productCost = getProductCost(order);
      const shippingExpense = orderShippingCosts(order, productRevenue).expense;
      return { revenue: productRevenue, productCost, shippingExpense, profit: productRevenue - productCost - shippingExpense };
    };
    const financials = delivered.map(getFinancials);
    const revenue = financials.reduce((sum, item) => sum + item.revenue, 0);
    const productCost = financials.reduce((sum, item) => sum + item.productCost, 0);
    const shippingExpense = financials.reduce((sum, item) => sum + item.shippingExpense, 0);
    const afterSalesEntries = afterSalesPeriod(afterSales, year, month);
    const afterSalesAdjustment = afterSalesEntries.reduce((sum, item) => sum + afterSalesImpact(item), 0);
    const profit = financials.reduce((sum, item) => sum + item.profit, 0) + afterSalesAdjustment;
    const states = [...new Set(filtered.map((order) => order.status))]
      .map((status) => ({ status, count: filtered.filter((order) => order.status === status).length }))
      .sort((a, b) => b.count - a.count);
    const timelineRows = delivered.flatMap((order) => {
      const date = order.date ? new Date(order.date) : null;
      if (!date || !Number.isFinite(date.getTime())) return [];
      const financial = getFinancials(order);
      return [{ date, revenue: financial.revenue, profit: financial.profit }];
    });
    const timeline = buildReportTimeline([...timelineRows, ...afterSalesEntries.map((entry) => ({ date: new Date(entry.date + 'T12:00:00'), revenue: 0, profit: afterSalesImpact(entry), orderCount: 0 }))], year, month, months);
    const products = new Map<string, { name: string; quantity: number; revenue: number }>();
    filtered.filter((order) => order.status !== 'Cancelado').forEach((order) => (order.items ?? []).forEach((item) => {
      const name = item.name?.trim() || `Produto ${item.productId ?? ''}`.trim();
      const key = `${item.productId ?? name}:${item.selectedVariant ?? ''}`;
      const current = products.get(key) ?? { name: item.selectedVariant ? `${name} · ${item.selectedVariant}` : name, quantity: 0, revenue: 0 };
      current.quantity += Number(item.quantity ?? 1);
      current.revenue += Number(item.price ?? 0) * Number(item.quantity ?? 1);
      products.set(key, current);
    }));
    return {
      filtered,
      delivered,
      revenue,
      productCost,
      shippingExpense,
      profit,
      margin: revenue ? (profit / revenue) * 100 : 0,
      average: delivered.length ? revenue / delivered.length : 0,
      afterSalesEntries, afterSalesAdjustment,
      states,
      timeline,
      topProducts: [...products.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5),
    };
  }, [groups, month, orders, year, afterSales]);

  const maxState = Math.max(1, ...report.states.map((item) => item.count));
  const periodLabel = year === 'all' ? 'Todo o histórico' : month === 'all' ? `Ano ${year}` : `${months[month]} ${year}`;
  const timelineGranularity = year === 'all' ? 'por ano' : month === 'all' ? 'por mês' : 'por dia';

  return <div className="reports-workspace">
    <section className="report-toolbar">
      <div><span><BarChart3 /></span><div><h2>Relatórios da loja</h2><p>Vendas e desempenho · {periodLabel}</p></div></div>
      <div className="report-filters">
        <label><CalendarDays /><span>Ano</span><select aria-label="Ano do relatório" value={year} onChange={(event) => { const value = event.target.value; setYear(value === 'all' ? 'all' : Number(value)); if (value === 'all') setMonth('all'); }}><option value="all">Histórico</option>{years.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <label><span>Vista</span><select aria-label="Mês do relatório" value={month} disabled={year === 'all'} onChange={(event) => setMonth(event.target.value === 'all' ? 'all' : Number(event.target.value))}><option value="all">12 meses</option>{months.map((item, index) => <option key={item} value={index}>{item}</option>)}</select></label>
      </div>
    </section>

    <div className="reports-grid">
      <article className="report-highlight"><span><CircleDollarSign /></span><p>Receita entregue</p><strong>{euro.format(report.revenue)}</strong><small>{report.delivered.length} encomendas concluídas</small></article>
      <article className="report-highlight"><span><ShoppingBag /></span><p>Encomendas</p><strong>{report.filtered.length}</strong><small>{report.filtered.length - report.delivered.length} ainda não entregues</small></article>
      <article className="report-highlight"><span><Clock3 /></span><p>Valor médio</p><strong>{euro.format(report.average)}</strong><small>por encomenda entregue</small></article>
      <article className="report-highlight"><span><PackageSearch /></span><p>Stock atual</p><strong>{groups.reduce((sum, group) => sum + group.available, 0)}</strong><small>{users.length} clientes · {categories.length} categorias</small></article>
      <article className={`report-highlight report-profit ${report.profit < 0 ? 'negative' : ''}`}><span><TrendingUp /></span><p>Lucro líquido</p><strong>{euro.format(report.profit)}</strong><small>Margem {report.margin.toFixed(1)}% · custos base {euro.format(report.productCost + report.shippingExpense)}{report.afterSalesEntries.length > 0 ? ' · ajustamento pós-venda ' + euro.format(report.afterSalesAdjustment) : ''}</small></article>
    </div>

    <section className="admin-panel after-sales-report"><header><div><h2>Devoluções e trocas · {periodLabel}</h2><p>Impacto confirmado: {euro.format(report.afterSalesAdjustment)}. Incluído no lucro, sem duplicar as vendas. Movimentos pela data do pagamento / receção; reposições de stock não são entradas de dinheiro.</p></div></header>
      <div className="after-sales-ledger">{report.afterSalesEntries.length ? report.afterSalesEntries.map((entry) => <article key={entry.caseId + entry.id}><div><a href={'/admin?order=' + encodeURIComponent(entry.orderId)}>#{entry.orderId}</a><strong>{entry.reversalOf ? 'Estorno · ' : ''}{AFTER_SALES_MONEY_LABELS[entry.kind]}</strong><small>{entry.date} · {entry.note}</small></div><b>{euro.format(afterSalesImpact(entry))}</b></article>) : <p>Sem movimentos confirmados neste período.</p>}</div>
      {afterSales.some((item) => item.state === 'OPEN') && <details><summary>Processos em acompanhamento · todos os meses ({afterSales.filter((item) => item.state === 'OPEN').length})</summary><div className="after-sales-ledger">{afterSales.filter((item) => item.state === 'OPEN').map((item) => <article key={item.id}><div><a href={'/admin?order=' + encodeURIComponent(item.orderId)}>#{item.orderId} · {item.name}</a><small>{AFTER_SALES_STATES[item.unitState]} · Por receber: {euro.format(afterSalesTotals([item]).pendingCredits)}</small></div></article>)}</div></details>}
    </section>
    <div className="report-dashboard-grid">
      <article className="admin-panel report-chart report-sales-chart"><header><div><h2>Receita e lucro</h2><p>Evolução das encomendas entregues {timelineGranularity}</p></div><div className="chart-legend"><span><i /> Receita</span><span><i /> Lucro</span></div></header>
        <div className="report-timeline-chart" role="img" aria-label={`Gráfico de receita e lucro de ${periodLabel}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={report.timeline} margin={{ top: 12, right: 8, left: 2, bottom: 2 }} barGap={3}>
              <CartesianGrid strokeDasharray="4 5" vertical={false} stroke="var(--report-chart-grid)" />
              <XAxis dataKey="axisLabel" axisLine={false} tickLine={false} tick={{ fill: 'var(--report-chart-text)', fontSize: 11, fontWeight: 700 }} interval={0} minTickGap={2} />
              <YAxis axisLine={false} tickLine={false} width={58} tick={{ fill: 'var(--report-chart-muted)', fontSize: 10 }} tickFormatter={(value) => `${Number(value).toLocaleString('pt-PT')} €`} />
              <Tooltip cursor={{ fill: 'var(--report-chart-hover)' }} content={<ReportTimelineTooltip />} />
              <Bar dataKey="revenue" name="Receita" fill="#f97316" radius={[6, 6, 2, 2]} maxBarSize={34} />
              <Bar dataKey="profit" name="Lucro" fill="#059669" radius={[6, 6, 2, 2]} maxBarSize={34} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </article>
      <article className="admin-panel report-chart"><header><div><h2>Encomendas por estado</h2><p>Distribuição no período escolhido</p></div></header><div className="report-state-list">{report.states.length ? report.states.map((item) => <div className="bar-row" key={item.status}><span>{item.status}</span><div><i style={{ width: `${(item.count / maxState) * 100}%` }} /></div><strong>{item.count}</strong></div>) : <p className="report-empty">Sem encomendas neste período.</p>}</div></article>
      <article className="admin-panel report-chart report-top-products"><header><div><h2>Produtos mais vendidos</h2><p>Exclui encomendas canceladas</p></div></header><div>{report.topProducts.length ? report.topProducts.map((item, index) => <div className="top-product-row" key={item.name}><span>{index + 1}</span><div><strong>{item.name}</strong><small>{euro.format(item.revenue)} em vendas</small></div><b>{item.quantity} un.</b></div>) : <p className="report-empty">Ainda não há produtos vendidos neste período.</p>}</div></article>
    </div>
  </div>;
}

function TableCard({ title, description, count, action, toolbar, children }: { title: string; description: string; count: string; action?: React.ReactNode; toolbar?: React.ReactNode; children: React.ReactNode }) {
  return <div className="admin-table-card"><div className="table-heading"><div><h2>{title}</h2><p>{description}</p></div><div className="table-heading-actions"><span>{count}</span>{action}</div></div>{toolbar}<div className="table-scroll">{children}</div></div>;
}
