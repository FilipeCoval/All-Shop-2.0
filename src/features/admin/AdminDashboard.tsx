import { Activity, AlertTriangle, BellRing, Boxes, CircleDollarSign, ClipboardList, Database, FileBarChart, Headphones, History, Import, Layers, LayoutDashboard, LogOut, Megaphone, Moon, PackageCheck, PackagePlus, Plus, RefreshCw, Search, Star, Sun, TicketPercent, UsersRound, Wrench } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadAdminSnapshot, subscribeSupportTickets } from './adminApi';
import type { AdminOrder, AdminSnapshot, InventoryLot, StockGroup } from './adminTypes';
import { buildStockGroups } from './stockMetrics';
import { ClientsSection, CouponsSection, ImportsSection, OrdersSection, ProductsSection, ReportsSection, SupportSection } from './AdminSections';
import { AdminDetails } from './AdminDetails';
import { StoreReviewsSection } from './StoreReviewsSection';
import { CatalogEditor, LotEditor } from './AdminEditors';
import { AdminActionEditor, type AdminActionTarget } from './AdminActionEditor';
import { AuditSection, BackupsSection, CategoriesSection, MarketingSection, StockWaitlistSection } from './AdminUtilitySections';
import type { Product } from '../../types/domain';
import { ImportEditor } from './ImportEditor';
import { TelegramOrderRecovery } from './TelegramOrderRecovery';
import { ManualOrderEditor } from './ManualOrderEditor';
import { LOGO_DARK_URL, LOGO_ICON_URL, STORE_NAME } from '../../../constants';
import { AdminCashbackSection } from './AdminCashbackSection';
import { AdminNotificationCenter, type AdminCashbackNotificationTarget } from './AdminNotificationCenter';
import { AdminPwaControls } from './AdminPwaControls';
import { AdminPushControls } from './AdminPushControls';
import { PreordersSection } from './PreordersSection';
import { reviewCatalogContent } from './adminMutations';
import { isPreorderWorkflowOrder } from './preorderRouting';
import { AdminAdvancedTools } from './AdminAdvancedTools';
import { TrafficSection } from './TrafficSection';

interface AdminDashboardProps {
  email: string;
  isDarkMode: boolean;
  onLogout: () => Promise<void>;
  onToggleDarkMode: () => void;
}

const loyaltyPreviewEnabled = import.meta.env.VITE_LOYALTY_PREVIEW === 'true';
const LoyaltyPreview = loyaltyPreviewEnabled ? lazy(() => import('../loyalty-preview/LoyaltyPreview').then(m => ({ default: m.LoyaltyPreview }))) : null;
const AnnualRecap = loyaltyPreviewEnabled ? lazy(() => import('./recap-preview/AnnualRecap')) : null;

type AdminTab = 'recap-preview' | 'loyalty-preview' | 'overview' | 'products' | 'orders' | 'preorders' | 'clients' | 'coupons' | 'support' | 'marketing' | 'waitlist' | 'imports' | 'cashback' | 'categories' | 'reports' | 'traffic' | 'reviews' | 'audit' | 'backups' | 'advanced';
const adminTabs = new Set<AdminTab>(['overview', 'products', 'orders', 'preorders', 'clients', 'coupons', 'support', 'marketing', 'waitlist', 'imports', 'cashback', 'categories', 'reports', 'traffic', 'reviews', 'audit', 'backups', 'advanced', ...(loyaltyPreviewEnabled ? ['loyalty-preview' as const, 'recap-preview' as const] : [])]);
const tabFromLocation = (): AdminTab => {
  const requested = typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('tab');
  return requested && adminTabs.has(requested as AdminTab) ? requested as AdminTab : 'overview';
};
const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const statusClass = (status: string) => `status status-${status.toLocaleLowerCase('pt').replace(/\s/g, '-')}`;
const orderDateValue = (date?: AdminOrder['date']) => {
  const value = new Date(date ?? 0).getTime();
  return Number.isFinite(value) ? value : 0;
};
const tabTitles: Record<AdminTab, string> = {
  'loyalty-preview': 'Fidelização e Embaixadores',
  'recap-preview': 'Recap 2026',
  overview: 'Hoje na loja', products: 'Produtos e stock', orders: 'Encomendas', preorders: 'Pré-reservas', clients: 'Clientes', advanced: 'Ferramentas avançadas',
  coupons: loyaltyPreviewEnabled ? 'Cupões e campanhas' : 'Cupões', support: 'Suporte', marketing: 'Marketing', waitlist: 'Lista de espera', imports: 'Importações', cashback: 'Cashback', categories: 'Categorias', reports: 'Relatórios', traffic: 'Visitantes', reviews: 'Avaliações da loja', audit: 'Histórico', backups: 'Backups',
};
const tabDescriptions: Record<AdminTab, string> = {
  'loyalty-preview': 'Escalões, rentabilidade e recompensas — demonstração com dados fictícios.',
  'recap-preview': 'O ano da All-Shop e dos seus administradores, em retrospectiva.',
  overview: 'O que precisa da sua atenção, sem ruído.',
  products: 'Um único local para catálogo, preços, variantes e lotes.',
  orders: 'Acompanhe o pedido desde a entrada até à entrega.',
  preorders: 'Pedidos futuros, confirmação de mensagens e pagamentos em duas fases.',
  clients: 'Contas, contactos, compras e AllPoints.',
  coupons: loyaltyPreviewEnabled ? 'Cupões, campanhas por escalão e recompensas da loja.' : 'Crie e acompanhe descontos da loja.',
  support: 'Pedidos de apoio e produtos procurados.',
  marketing: 'Comunicação com clientes que aceitaram notificações.',
  waitlist: 'Pedidos de aviso para artigos temporariamente esgotados.',
  imports: 'Compras a fornecedores, envios e custos.',
  cashback: 'Valores por receber e confirmação segura da sua receção.',
  categories: 'Organização visual do catálogo.',
  reports: 'Indicadores essenciais da operação.',
  traffic: 'Visitas, visitantes e atividade em tempo real.',
  reviews: 'Opiniões verificadas sobre a experiência de compra.',
  advanced: 'Recuperação, manutenção e correções excecionais, separadas do trabalho diário.',
  audit: 'Registo das alterações administrativas.',
  backups: 'Exportação segura dos dados atuais.',
};

export function AdminDashboard({ email, isDarkMode, onLogout, onToggleDarkMode }: AdminDashboardProps) {
  const [tab, setTabState] = useState<AdminTab>(() => tabFromLocation());
  const [operationPreview, setOperationPreview] = useState(() => loyaltyPreviewEnabled && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('benefits') === '1');
  // Normal navigation (including real order/ticket notifications) always opens
  // the existing operational screen, never a fictional queue.
  const setTab = useCallback((next: AdminTab) => {
    setOperationPreview(false);
    setTabState(next);
  }, []);
  const operationTab = tab === 'support' || tab === 'preorders' || tab === 'coupons' ? tab : null;
  const operationSection = operationTab === 'coupons' ? 'campaigns' : operationTab;
  const operationLabels = operationTab === 'coupons'
    ? ['Área de cupões e campanhas', 'Cupões da loja', 'Campanhas e recompensas (teste)']
    : operationTab === 'support'
      ? ['Área de suporte', 'Pedidos da loja', 'Atendimento prioritário (teste)']
      : ['Área de pré-reservas', 'Pré-reservas da loja', 'Fila prioritária (teste)'];
  const showOperationPreview = loyaltyPreviewEnabled && operationTab !== null && operationPreview;
  const [data, setData] = useState<AdminSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<AdminOrder | null>(null);
  const [selectedStock, setSelectedStock] = useState<StockGroup | null>(null);
  const [catalogEditorOpen, setCatalogEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [lotEditorOpen, setLotEditorOpen] = useState(false);
  const [editingLot, setEditingLot] = useState<InventoryLot | null>(null);
  const [initialLotProductId, setInitialLotProductId] = useState<number | undefined>();
  const [actionTarget, setActionTarget] = useState<AdminActionTarget | null>(null);
  const [importEditorOpen, setImportEditorOpen] = useState(false);
  const [editingImport, setEditingImport] = useState<AdminSnapshot['imports'][number] | null>(null);
  const [telegramRecoveryOpen, setTelegramRecoveryOpen] = useState(false);
  const [manualOrderOpen, setManualOrderOpen] = useState(false);
  const [catalogReviewBusy, setCatalogReviewBusy] = useState(false);
  // Todas as ações da dashboard que alteram dados aguardam por esta atualização.
  // Se coincidir com a atualização automática ao voltar à janela, reutilizamos a
  // mesma promessa em vez de terminar mais cedo e deixar o painel com dados antigos.
  const refreshInFlight = useRef<Promise<void> | null>(null);
  const automaticRefreshPaused = useRef(false);
  const requestedOrderId = useRef(typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('order') || '');
  automaticRefreshPaused.current = Boolean(
    selectedOrder
    || catalogEditorOpen
    || lotEditorOpen
    || actionTarget
    || importEditorOpen
    || telegramRecoveryOpen
    || manualOrderOpen,
  );

  const refresh = useCallback((silent = false): Promise<void> => {
    if (refreshInFlight.current) return refreshInFlight.current;
    const refreshPromise = (async () => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const snapshot = await loadAdminSnapshot();
        setData(snapshot);
        setSelectedOrder((current) => current ? snapshot.orders.find((order) => order.id === current.id) ?? current : null);
        setActionTarget((current) => current?.kind === 'client'
          ? { ...current, value: snapshot.users.find((user) => user.id === current.value.id) ?? current.value }
          : current);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Não foi possível carregar a dashboard.');
      } finally {
        setLoading(false);
        refreshInFlight.current = null;
      }
    })();
    refreshInFlight.current = refreshPromise;
    return refreshPromise;
  }, []);

  const reviewCatalog = async () => {
    if (!window.confirm('Aplicar a revisão preparada às descrições, destaques e especificações do catálogo? Preços, stock e fotografias não serão alterados.')) return;
    setCatalogReviewBusy(true); setError(null);
    try {
      await reviewCatalogContent();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível rever o conteúdo do catálogo.');
    } finally {
      setCatalogReviewBusy(false);
    }
  };

  useEffect(() => {
    void refresh();
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible' && !automaticRefreshPaused.current) void refresh(true);
    };
    const interval = window.setInterval(refreshWhenVisible, 60_000);
    const refreshFromPush = () => void refresh(true);
    window.addEventListener('focus', refreshWhenVisible);
    window.addEventListener('allshop-admin-push', refreshFromPush);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      window.removeEventListener('allshop-admin-push', refreshFromPush);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [refresh]);

  useEffect(() => {
    try {
      return subscribeSupportTickets(
        (tickets) => setData((current) => current ? { ...current, tickets } : current),
        (cause) => setError(cause.message || 'Não foi possível acompanhar o suporte em tempo real.'),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível acompanhar o suporte em tempo real.');
      return undefined;
    }
  }, []);

  useEffect(() => {
    if (!data || !requestedOrderId.current) return;
    const requested = requestedOrderId.current.replace(/^#/, '');
    const order = data.orders.find((item) => item.id.replace(/^#/, '') === requested);
    requestedOrderId.current = '';
    if (order) {
      setTab(isPreorderWorkflowOrder(order) ? 'preorders' : 'orders');
      setSelectedOrder(order);
    }
  }, [data, setTab]);

  const stockGroups = useMemo(
    () => data ? buildStockGroups(data.lots, data.products, data.reservations) : [],
    [data],
  );
  const currentSelectedStock = selectedStock
    ? stockGroups.find((group) => group.productId === selectedStock.productId) ?? selectedStock
    : null;
  const totalAvailable = stockGroups.reduce((sum, group) => sum + group.available, 0);
  const activePreorders = (data?.orders ?? []).filter((order) => order.preorder?.kind === 'PREORDER' && !['CANCELLED', 'EXPIRED', 'FULFILLED'].includes(order.preorder.status ?? '') && order.status !== 'Cancelado').length;
  const pendingOrders = (data?.orders ?? []).filter((order) => ['Pendente', 'Processamento', 'Pago'].includes(order.status)).length;
  const completedRevenue = (data?.orders ?? []).filter((order) => order.status === 'Entregue').reduce((sum, order) => sum + Number(order.total ?? 0), 0);
  const warningCount = stockGroups.filter((group) => group.warnings.length > 0).length;
  const unreadSupportCount = (data?.tickets ?? []).filter((ticket) => ticket.unreadAdmin).length;
  const pendingCashbackCount = (data?.lots ?? []).filter((lot) => Number(lot.cashbackValue ?? 0) > 0 && (!lot.cashbackStatus || String(lot.cashbackStatus).toUpperCase() === 'PENDING')).length;
  const recentOrders = useMemo(
    () => [...(data?.orders ?? [])]
      .sort((left, right) => orderDateValue(right.date) - orderDateValue(left.date))
      .slice(0, 6),
    [data?.orders],
  );

  const openCashbackNotification = (_target: AdminCashbackNotificationTarget) => {
    setTab('cashback');
  };

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <a href="/" className="admin-brand" aria-label="All-Shop, voltar à loja">
          <img src={LOGO_DARK_URL} alt={STORE_NAME} className="admin-brand-logo admin-brand-logo-full" />
          <img src={LOGO_ICON_URL} alt="" aria-hidden="true" className="admin-brand-logo-icon" />
        </a>
        <nav>
          <p className="admin-nav-label">Operação</p>
          <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}><LayoutDashboard /> Hoje</button>
          <button className={tab === 'products' ? 'active' : ''} onClick={() => setTab('products')}><Boxes /> Produtos e stock</button>
          <button className={tab === 'orders' ? 'active' : ''} onClick={() => setTab('orders')}><ClipboardList /> Encomendas</button>
          <button className={tab === 'preorders' ? 'active' : ''} onClick={() => { setTab('preorders'); setSearch(''); }}><PackageCheck /> Pré-reservas{activePreorders > 0 && <span className="admin-nav-count">{activePreorders}</span>}</button>
          <button className={tab === 'clients' ? 'active' : ''} onClick={() => setTab('clients')}><UsersRound /> Clientes</button>
          {loyaltyPreviewEnabled && <button className={tab === 'loyalty-preview' ? 'active' : ''} onClick={() => { setTab('loyalty-preview'); setSearch(''); }}><TicketPercent /> Fidelização</button>}
          <button className={tab === 'support' ? 'active' : ''} onClick={() => setTab('support')}><Headphones /> Suporte{unreadSupportCount > 0 && <span className="admin-nav-count">{unreadSupportCount}</span>}</button>
          <button className={tab === 'reports' ? 'active' : ''} onClick={() => setTab('reports')}><FileBarChart /> Relatórios</button>
          {AnnualRecap && <button className={tab === 'recap-preview' ? 'active' : ''} onClick={() => {setTab('recap-preview');setSearch('');}}><Star /> Recap 2026</button>}
          <button className={tab === 'traffic' ? 'active' : ''} onClick={() => setTab('traffic')}><Activity /> Visitantes</button>
          <button className={tab === 'reviews' ? 'active' : ''} onClick={() => setTab('reviews')}><Star /> Avaliações da loja</button>
          <p className="admin-nav-label">Crescimento</p>
          <button className={tab === 'coupons' ? 'active' : ''} onClick={() => setTab('coupons')}><TicketPercent /> {tabTitles.coupons}</button>
          <button className={tab === 'marketing' ? 'active' : ''} onClick={() => setTab('marketing')}><Megaphone /> Marketing</button>
          <button className={tab === 'waitlist' ? 'active' : ''} onClick={() => setTab('waitlist')}><BellRing /> Lista de espera{data && data.stockAlerts.filter((alert) => alert.status !== 'NOTIFIED').length > 0 && <span className="admin-nav-count">{data.stockAlerts.filter((alert) => alert.status !== 'NOTIFIED').length}</span>}</button>
          <p className="admin-nav-label">Gestão</p>
          <button className={tab === 'imports' ? 'active' : ''} onClick={() => setTab('imports')}><Import /> Importações</button>
          <button className={tab === 'cashback' ? 'active' : ''} onClick={() => setTab('cashback')}><CircleDollarSign /> Cashback{pendingCashbackCount > 0 && <span className="admin-nav-count">{pendingCashbackCount}</span>}</button>
          <button className={tab === 'categories' ? 'active' : ''} onClick={() => setTab('categories')}><Layers /> Categorias</button>
          <button className={tab === 'audit' ? 'active' : ''} onClick={() => setTab('audit')}><History /> Histórico</button>
          <button className={tab === 'backups' ? 'active' : ''} onClick={() => setTab('backups')}><Database /> Backups</button>
          <button className={tab === 'advanced' ? 'active' : ''} onClick={() => { setTab('advanced'); setSearch(''); }} title="Ferramentas avançadas"><Wrench /> Ferramentas avançadas</button>
        </nav>
        <div className="admin-sidebar-footer">
          <span>{email}</span>
          <button onClick={() => void onLogout()}><LogOut /> Terminar sessão</button>
        </div>
      </aside>

      <section className="admin-content">
        <header className="admin-topbar">
          <div className="admin-page-heading"><p className="eyebrow">Centro de controlo</p><h1>{tabTitles[tab]}</h1><p className="admin-page-description">{tabDescriptions[tab]}</p></div>
          <div className="admin-actions">
            {!showOperationPreview && !['overview', 'marketing', 'cashback', 'reports', 'traffic', 'backups', 'advanced', 'loyalty-preview', 'recap-preview'].includes(tab) && <div className="admin-page-tools">
              <label className="admin-search"><Search /><input aria-label={`Pesquisar em ${tabTitles[tab].toLocaleLowerCase('pt')}`} placeholder={`Pesquisar em ${tabTitles[tab].toLocaleLowerCase('pt')}…`} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              {tab === 'orders' && <div className="order-create-actions"><button className="manual-order-button" type="button" onClick={() => setManualOrderOpen(true)}><Plus /> Nova encomenda</button></div>}
            </div>}
            <div className="admin-system-tools" role="group" aria-label="Ferramentas da administração">
            <AdminPwaControls />
            <AdminPushControls />
            {data && <AdminNotificationCenter
              data={data}
              stockGroups={stockGroups}
              onOrder={(order) => { setTab(isPreorderWorkflowOrder(order) ? 'preorders' : 'orders'); setSelectedOrder(order); setSelectedStock(null); }}
              onSupport={(ticket) => { setTab('support'); setActionTarget({ kind: 'ticket', value: ticket }); }}
              onRequest={(request) => { setTab('support'); setActionTarget({ kind: 'request', value: request }); }}
              onStock={(group) => { setTab('products'); setSelectedStock(group); setSelectedOrder(null); }}
              onCashback={openCashbackNotification}
            />}
            <button className="admin-theme-button" type="button" onClick={onToggleDarkMode} aria-label={isDarkMode ? 'Ativar modo claro' : 'Ativar modo escuro'} aria-pressed={isDarkMode} title={isDarkMode ? 'Modo claro' : 'Modo escuro'}>
              {isDarkMode ? <Sun /> : <Moon />}
              <span>{isDarkMode ? 'Modo claro' : 'Modo escuro'}</span>
            </button>
            <button className="refresh-button" onClick={() => void refresh()} disabled={loading}><RefreshCw className={loading ? 'spin' : ''} /> Atualizar</button>
            </div>
          </div>
        </header>

        {loyaltyPreviewEnabled && operationTab && <div className="lot-filters" role="group" aria-label={operationLabels[0]}>
          <button type="button" className={!showOperationPreview ? 'active' : ''} aria-pressed={!showOperationPreview} onClick={() => setOperationPreview(false)}>{operationLabels[1]}</button>
          <button type="button" className={showOperationPreview ? 'active' : ''} aria-pressed={showOperationPreview} onClick={() => setOperationPreview(true)}>{operationLabels[2]}</button>
        </div>}
        {showOperationPreview && operationSection && LoyaltyPreview && <Suspense fallback={<div className="admin-loading"><RefreshCw className="spin" /> A carregar benefícios…</div>}><LoyaltyPreview key={operationTab} mode="admin" adminSection={operationSection} marginCatalog={operationSection==='campaigns'&&data?{products:data.products,lots:data.lots,orders:data.orders}:undefined}/></Suspense>}

        {tab !== 'loyalty-preview' && !showOperationPreview && error && <div className="admin-error">{error}</div>}
        {tab !== 'loyalty-preview' && !showOperationPreview && loading && !data && <div className="admin-loading"><RefreshCw className="spin" /> A carregar dados protegidos…</div>}

        {tab === 'loyalty-preview' && LoyaltyPreview && <Suspense fallback={<div className="admin-loading"><RefreshCw className="spin" /> A carregar fidelização…</div>}><LoyaltyPreview mode="admin" /></Suspense>}

        {data && tab === 'overview' && (
          <>
            <div className="kpi-grid">
              <article><span className="kpi-icon blue"><PackageCheck /></span><p>Disponível</p><strong>{totalAvailable}</strong><small>unidades para venda</small></article>
              <article><span className="kpi-icon orange"><ClipboardList /></span><p>Por tratar</p><strong>{pendingOrders}</strong><small>encomendas ativas</small></article>
              <article><span className="kpi-icon green"><CircleDollarSign /></span><p>Vendas entregues</p><strong>{euro.format(completedRevenue)}</strong><small>histórico carregado</small></article>
              <article><span className="kpi-icon red"><AlertTriangle /></span><p>Atenção</p><strong>{warningCount}</strong><small>produtos a verificar</small></article>
            </div>
            <TrafficSection compact onOpen={() => setTab('traffic')} />
            <section className="admin-quick-actions">
              <div><p className="eyebrow">Ações rápidas</p><h2>O que quer fazer?</h2></div>
              <button onClick={() => { setEditingProduct(null); setCatalogEditorOpen(true); }}><span><Plus /></span><strong>Novo produto</strong><small>Criar ficha, preço e descrição</small></button>
              <button onClick={() => { setEditingLot(null); setInitialLotProductId(undefined); setLotEditorOpen(true); }}><span><PackagePlus /></span><strong>Entrada de stock</strong><small>Adicionar um lote a um produto</small></button>
              <button onClick={() => setTab('orders')}><span><ClipboardList /></span><strong>Gerir encomendas</strong><small>Estados, cancelamentos e envios</small></button>
            </section>
            <div className="admin-panels">
              <article className="admin-panel">
                <header><div><h2>Alertas de stock</h2><p>Inconsistências detetadas automaticamente</p></div><button onClick={() => setTab('products')}>Ver todos</button></header>
                <div className="alert-list">
                  {stockGroups.filter((group) => group.warnings.length).slice(0, 6).map((group) => (
                    <div key={`${group.productId}:${group.name}`}><AlertTriangle /><span><strong>{group.name}</strong><small>{group.warnings[0]}</small></span></div>
                  ))}
                  {warningCount === 0 && <p className="empty-inline">Sem divergências detetadas.</p>}
                </div>
              </article>
              <article className="admin-panel">
                <header><div><h2>Encomendas recentes</h2><p>Última atividade da loja</p></div><button onClick={() => setTab('orders')}>Ver todas</button></header>
                <div className="recent-orders">
                  {recentOrders.map((order) => (
                    <div key={order.id}><span><strong>#{order.id.replace(/^#/, '')}</strong><small>{order.shippingInfo?.name ?? 'Cliente'}</small></span><b className={statusClass(order.status)}>{order.status}</b></div>
                  ))}
                </div>
              </article>
            </div>
          </>
        )}

        {data && tab === 'products' && <ProductsSection products={data.products} groups={stockGroups} search={search} onCreateProduct={() => { setEditingProduct(null); setCatalogEditorOpen(true); }} onEditProduct={(product) => { setEditingProduct(product); setCatalogEditorOpen(true); }} onCreateLot={(productId) => { setEditingLot(null); setInitialLotProductId(productId); setLotEditorOpen(true); }} onOpenStock={(group) => { setSelectedStock(group); setSelectedOrder(null); }} />}
        {data && tab === 'traffic' && <TrafficSection />}
        {data && tab === 'orders' && <OrdersSection orders={data.orders.filter((order) => !isPreorderWorkflowOrder(order))} search={search} onOpen={(order) => { setSelectedOrder(order); setSelectedStock(null); }} />}
        {data && tab === 'preorders' && !showOperationPreview && <PreordersSection orders={data.orders} search={search} onOpen={(order) => { setSelectedOrder(order); setSelectedStock(null); }} />}
        {data && tab === 'clients' && <ClientsSection users={data.users} search={search} onOpen={(user) => setActionTarget({ kind: 'client', value: user })} />}
        {data && tab === 'coupons' && !showOperationPreview && <CouponsSection coupons={data.coupons} products={data.products} search={search} onCreate={() => setActionTarget({ kind: 'coupon', value: null })} onEdit={(coupon) => setActionTarget({ kind: 'coupon', value: coupon })} />}
        {data && tab === 'support' && !showOperationPreview && <SupportSection tickets={data.tickets} requests={data.requests} search={search} onTicket={(ticket) => setActionTarget({ kind: 'ticket', value: ticket })} onRequest={(request) => setActionTarget({ kind: 'request', value: request })} />}
        {data && tab === 'reviews' && <StoreReviewsSection reviews={data.storeReviews} onChanged={refresh} />}
        {data && tab === 'marketing' && <MarketingSection users={data.users} onSent={refresh} />}
        {data && tab === 'waitlist' && <StockWaitlistSection alerts={data.stockAlerts} groups={stockGroups} onChanged={refresh} />}
        {data && tab === 'imports' && <ImportsSection shipments={data.imports} search={search} onCreate={() => { setEditingImport(null); setImportEditorOpen(true); }} onOpen={(shipment) => { setEditingImport(shipment); setImportEditorOpen(true); }} />}
        {data && tab === 'cashback' && <AdminCashbackSection lots={data.lots} onChanged={refresh} />}
        {data && tab === 'categories' && <CategoriesSection categories={data.categories} search={search} onCreate={() => setActionTarget({ kind: 'category', value: null })} onEdit={(category) => setActionTarget({ kind: 'category', value: category })} onChanged={refresh} />}
{data && tab === 'reports' && <ReportsSection afterSales={data.afterSales} orders={data.orders} groups={stockGroups} users={data.users} categories={data.categories} />}
        {data && tab === 'recap-preview' && AnnualRecap && <Suspense fallback={<div className="admin-loading"><RefreshCw className="spin" /> A preparar o recap…</div>}><AnnualRecap data={data} email={email}/></Suspense>}
        {data && tab === 'audit' && <AuditSection entries={data.audit} search={search} />}
        {data && tab === 'backups' && <BackupsSection data={data} />}
        {data && tab === 'advanced' && <AdminAdvancedTools groups={stockGroups} orders={data.orders} users={data.users} reviewingCatalog={catalogReviewBusy} onRecoverTelegram={() => setTelegramRecoveryOpen(true)} onReviewCatalog={() => void reviewCatalog()} onStock={(group) => { setSelectedStock(group); setSelectedOrder(null); }} onOrder={(order) => { setSelectedOrder(order); setSelectedStock(null); }} onClient={(client) => setActionTarget({ kind: 'client', value: client, advancedTools: true })} />}
      </section>
<AdminDetails advancedTools={tab === 'advanced'} afterSales={data?.afterSales ?? []} order={selectedOrder} stock={currentSelectedStock} lots={data?.lots ?? []} orders={data?.orders ?? []} products={data?.products ?? []} onClose={() => { setSelectedOrder(null); setSelectedStock(null); }} onChanged={refresh} onOpenOrder={(order) => { setSelectedOrder(order); setSelectedStock(null); }} onEditLot={(lot) => { setEditingLot(lot); setInitialLotProductId(lot.publicProductId); setLotEditorOpen(true); }} />
      {data && <CatalogEditor open={catalogEditorOpen} product={editingProduct} categories={data.categories} reviews={data.reviews} onClose={() => setCatalogEditorOpen(false)} onSaved={refresh} />}
      {data && <LotEditor open={lotEditorOpen} lot={editingLot} initialProductId={initialLotProductId} products={data.products} onClose={() => setLotEditorOpen(false)} onSaved={refresh} />}
      {data && <ImportEditor open={importEditorOpen} shipment={editingImport} products={data.products} onClose={() => setImportEditorOpen(false)} onSaved={refresh} />}
      {data && <TelegramOrderRecovery open={telegramRecoveryOpen} products={data.products} onClose={() => setTelegramRecoveryOpen(false)} onSaved={refresh} />}
      {data && <ManualOrderEditor open={manualOrderOpen} products={data.products} lots={data.lots} reservations={data.reservations} onClose={() => setManualOrderOpen(false)} onSaved={refresh} />}
      <AdminActionEditor target={actionTarget} orders={data?.orders ?? []} users={data?.users ?? []} products={data?.products ?? []} onClose={() => setActionTarget(null)} onSaved={refresh} />
    </main>
  );
}
