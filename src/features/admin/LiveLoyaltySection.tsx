import {loyaltyProfileRequest} from '../../../services/api';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import type { AdminSnapshot } from './adminTypes';
import { computeLoyaltyProjection, type OrderAssessment } from '../../domain/liveLoyalty';
import { ACHIEVEMENT_LEVELS } from '../../domain/annualAchievements';
import { loadLoyaltyReviews, verifyLoyaltyOrder, revokeLoyaltyOrder, recordLoyaltyFreight } from './adminMutations';
import './liveLoyalty.css';
import AnnualAchievementsAdmin from './AnnualAchievementsAdmin';

type Row = OrderAssessment & { documentId: string; fingerprint: string; verified: boolean; stale: boolean; confirmedAt: string | null; canRecordFreight: boolean };
const euro = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const money = (cents: number | null) => cents === null ? '—' : euro.format(cents / 100);
const label = { eligible: 'Pronta para conferência', review: 'A conferir dados', waiting: 'Em espera', excluded: 'Excluída' };

export default function LiveLoyaltySection({ data, onOrder }: { data: AdminSnapshot; onOrder: (id: string) => void }) {
  const [programActive,setProgramActive]=useState<boolean|null>(null);
  const [wallets,setWallets]=useState<Record<string,{balanceCents:number;tier:string;contributionCents:number;ambassadorActive:boolean;referredCustomers:number;pendingReferrals:number;referredCoinsCents:number;referredPaidCents:number}>|null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const refresh = useCallback(async () => {
    setBusy('refresh'); setError('');
    try { const [review,wallet]=await Promise.all([loadLoyaltyReviews(),loyaltyProfileRequest('admin_wallets')]);setRows(review.rows as Row[]);setWallets(wallet.wallets);setProgramActive(wallet.program?.active===true); }
    catch (cause) { setRows(null); setError(cause instanceof Error ? cause.message : 'Não foi possível carregar os dados.'); }
    finally { setBusy(''); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh, data.orders, data.lots, data.afterSales]);
  const clients = useMemo(() => data.users.filter(user => !user.isGuest && !user.isMerged).map(user => {
    const orders = (rows ?? []).filter(row => row.userId === user.id);
    return { user, projected: computeLoyaltyProjection(user.tier, orders), verified: computeLoyaltyProjection(user.tier, orders.filter(row => row.verified)),
      count: orders.filter(row => row.verified).length };
  }).sort((a, b) => ACHIEVEMENT_LEVELS.indexOf(b.projected.tier) - ACHIEVEMENT_LEVELS.indexOf(a.projected.tier)), [data.users, rows]);
  const match = (value: string) => value.toLocaleLowerCase('pt').includes(search.trim().toLocaleLowerCase('pt'));
  const visible = (rows ?? []).filter(row => !row.outsideProgram && (filter === 'all' || (filter === 'verified' ? row.verified : filter === 'stale' ? row.stale : row.state === filter && !row.verified))
    && match(`${row.id} ${clients.find(client => client.user.id === row.userId)?.user.name ?? ''}`));
  const recordFreight = async (row: Row) => {
    const input = window.prompt(`Custo efetivo da transportadora de #${row.id}, comprovado pelo pagamento/fatura. Não introduza uma estimativa. Em euros (ex.: 5,40).`, row.recordedFreight && row.freightCents !== null ? (row.freightCents / 100).toFixed(2).replace('.', ',') : '');
    if (input === null) return;
    if (!/^\d+(?:[,.]\d{1,2})?$/.test(input.trim())) { setError('Introduza um valor válido em euros.'); return; }
    const cents = Math.round(Number(input.trim().replace(',', '.')) * 100);
    if (!Number.isSafeInteger(cents) || cents > 1000000) { setError('Custo inválido.'); return; }
    if (!window.confirm(`Registar ${money(cents)} como custo comprovado de transporte de #${row.id}? Não altera o preço da encomenda. Se já foi conferida, reverte as recompensas para permitir nova conferência.`)) return;
    setBusy(row.documentId); setError('');
    try { setRows((await recordLoyaltyFreight(row.documentId, row.fingerprint, cents)).rows as Row[]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha ao registar os portes.'); }
    finally { setBusy(''); }
  };
  const verify = async (row: Row) => {
    if (!window.confirm(`Conferir #${row.id}?\nProdutos pagos: ${money(row.paidCents)}\nPortes cobrados: ${money(row.shippingPaidCents)}\nAquisição líquida: ${money(row.productCostCents)}\nTransportadora: ${money(row.freightCents)}\nContribuição: ${money(row.contributionCents)}\n\nConfirma que o pagamento, entrega e custos são reais, e não há reembolso pendente? A conferência atribui a progressão e recompensas elegíveis uma única vez.`)) return;
    setBusy(row.documentId); setError('');
    try { setRows((await verifyLoyaltyOrder(row.documentId, row.fingerprint)).rows as Row[]); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha ao confirmar. Atualize os dados.'); }
    finally { setBusy(''); }
  };
  const revoke = async (row: Row) => {
    if (!window.confirm(`Retirar a conferência de #${row.id}? Não altera a encomenda; reverte as recompensas atribuídas por esta conferência.`)) return;
    setBusy(row.documentId); setError('');
    try { await revokeLoyaltyOrder(row.id); await refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Falha ao retirar conferência.'); }
    finally { setBusy(''); }
  };
  return <div className="loyalty-live space-y-5">
    <section className="admin-table-card p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold flex items-center gap-2"><ShieldCheck size={23}/> Fidelização e Afiliados</h2><div className="flex flex-wrap gap-2"><button type="button" className="admin-secondary-button" onClick={()=>document.getElementById('conquistas-anuais')?.scrollIntoView({behavior:'smooth',block:'start'})}>Conquistas anuais</button><button className="admin-secondary-button" disabled={!!busy} onClick={() => void refresh()}><RefreshCw size={16}/> Atualizar</button></div></div>
      <p className="text-sm opacity-80">Apenas novas encomendas criadas a partir de 1 de janeiro de 2027 (Portugal). O histórico de 2026 mantém os níveis Bronze, Prata e Ouro, os pontos e os vouchers. As recompensas são atribuídas ao confirmar vendas elegíveis após 14 dias da entrega.</p>
      <p className="font-semibold" role="status">{programActive===null?'A confirmar ativação no servidor…':programActive?'Programa 2027 ativo.':'Programa 2027 ainda não ativo no servidor.'}</p>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[["Clientes", clients.length], ["Vendas conferidas", rows?.filter(row => row.verified).length], ["Prontas a conferir", rows?.filter(row => row.state === 'eligible' && !row.verified).length], ["Dados a corrigir", rows?.filter(row => !row.outsideProgram && (row.state === 'review' || row.stale)).length]].map(([title, value]) => <div key={title} className="rounded-xl border border-slate-400/25 p-4"><div className="text-sm opacity-70">{title}</div><div className="text-2xl font-bold">{value ?? '—'}</div></div>)}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">{ACHIEVEMENT_LEVELS.map(level => <div key={level} className="rounded-lg border border-slate-400/25 p-3"><div className="font-bold">{level}</div><div className="text-sm opacity-80">{rows ? clients.filter(client => client.projected.tier === level).length : '—'} projetados</div></div>)}</div>
      <p className="text-xs opacity-70">Progressão superior exclusivamente com compras elegíveis de 2027 em diante; Bronze, Prata e Ouro já conquistados são preservados. AllCoins e afiliados: apenas Mestre elegível no momento da compra. {rows?.filter(row => row.outsideProgram).length ?? "—"} encomendas fora do novo programa (não precisam de conferência).</p>
      {error && <p role="alert" className="text-red-500 flex items-center gap-2"><AlertTriangle size={18}/>{error}</p>}
      {busy === 'refresh' && <p>A carregar os registos do servidor…</p>}
    </section>
    {wallets&&<section className="admin-table-card p-5 space-y-3"><h2 className="text-xl font-bold">AllCoins e afiliados</h2><div className="grid grid-cols-2 md:grid-cols-4 gap-3">{[['AllCoins disponíveis',money(Object.values(wallets).reduce((n,p)=>n+Math.max(0,p.balanceCents),0))],['Afiliados ativos',Object.values(wallets).filter(p=>p.ambassadorActive).length],['Clientes associados',Object.values(wallets).reduce((n,p)=>n+p.referredCustomers,0)],['Convites por qualificar',Object.values(wallets).reduce((n,p)=>n+p.pendingReferrals,0)]].map(([label,value])=><div key={label} className="rounded-xl border p-3"><small>{label}</small><div className="text-xl font-bold">{value}</div></div>)}</div><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th>Cliente</th><th>Nível</th><th>AllCoins</th><th>Contribuição</th><th>Afiliado</th><th>Associados</th><th>Por qualificar</th><th>Recompensas por convite</th></tr></thead><tbody>{data.users.filter(u=>wallets[u.id]?.tier||wallets[u.id]?.ambassadorActive||wallets[u.id]?.balanceCents).map(u=>{const w=wallets[u.id];return <tr key={u.id} className="border-t"><td>{u.name||u.email}</td><td>{w.tier||u.tier}</td><td>{(w.balanceCents/100).toFixed(2)}</td><td>{money(w.contributionCents)}</td><td>{w.ambassadorActive?'Ativo':'—'}</td><td>{w.referredCustomers}</td><td>{w.pendingReferrals}</td><td>{(w.referredCoinsCents/100).toFixed(2)}</td></tr>;})}</tbody></table></div></section>}
    <AnnualAchievementsAdmin users={data.users} wallets={wallets}/>
    {rows && <>
      <section className="admin-table-card p-5 space-y-3">
        <div className="flex flex-wrap gap-3 justify-between items-center"><h2 className="text-lg font-bold">Progressão dos clientes</h2><input className="rounded-lg border border-slate-400/40 bg-transparent p-2" value={search} onChange={event => setSearch(event.target.value)} placeholder="Pesquisar cliente ou encomenda" aria-label="Pesquisar fidelização" /></div>
        <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr className="border-b border-slate-400/30"><th className="p-2">Cliente</th><th className="p-2">Nível atual</th><th className="p-2">AllPoints atuais</th><th className="p-2">Nível projetado</th><th className="p-2">Com despesas conferidas</th><th className="p-2">Contribuição projetada</th><th className="p-2">Vendas conferidas</th></tr></thead><tbody>{clients.filter(client => match(`${client.user.name ?? ''} ${client.user.email ?? ''}`)).map(({user, projected, verified, count}) => <tr key={user.id} className="border-b border-slate-400/15"><td className="p-2 font-semibold">{user.name || user.email || user.id}</td><td className="p-2">{user.tier || 'Bronze'}</td><td className="p-2">{user.loyaltyPoints ?? 0}</td><td className="p-2">{projected.tier}</td><td className="p-2">{verified.tier}</td><td className="p-2">{money(projected.projectedContributionCents)}</td><td className="p-2">{count}</td></tr>)}</tbody></table></div>
      </section>
      <section className="admin-table-card p-5 space-y-3">
        <div className="flex flex-wrap justify-between items-center gap-2"><h2 className="text-lg font-bold">Encomendas do programa 2027</h2><select className="rounded-lg border border-slate-400/40 bg-transparent p-2" value={filter} onChange={event => setFilter(event.target.value)} aria-label="Filtrar encomendas"><option value="all">Todas</option><option value="eligible">Prontas a conferir</option><option value="review">Dados a corrigir</option><option value="waiting">Em espera</option><option value="verified">Conferidas</option><option value="stale">Conferência desatualizada</option><option value="excluded">Excluídas</option></select></div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-slate-400/30"><th className="p-2">Encomenda</th><th className="p-2">Produtos pagos</th><th className="p-2">Contribuição</th><th className="p-2">Estado</th><th className="p-2">Ação</th></tr></thead><tbody>{visible.map(row => <tr key={row.documentId} className="border-b border-slate-400/15"><td className="p-2"><button className="text-blue-500 font-semibold underline" onClick={() => onOrder(row.id)}>#{row.id}</button></td><td className="p-2 whitespace-nowrap">{money(row.paidCents)}</td><td className="p-2 whitespace-nowrap">{money(row.contributionCents)}</td><td className="p-2"><strong>{row.verified ? 'Conferida' : row.stale ? 'Requer nova conferência' : label[row.state]}</strong>{row.reasons.map((reason, i) => <div key={i} className="text-xs opacity-75">{reason}</div>)}{row.shippingNeedsConfirmation && !row.verified && <div className="text-xs opacity-75">Portes por confirmar: {money(row.freightCents)}</div>}{row.recordedFreight && <div className="text-xs text-green-600">Portes reais registados: {money(row.freightCents)}</div>}</td><td className="p-2"><div className="flex flex-wrap gap-2">{row.canRecordFreight && <button className="text-blue-500 underline" disabled={!!busy} onClick={() => void recordFreight(row)}>{row.recordedFreight ? 'Editar portes reais' : 'Registar portes reais'}</button>}{row.verified || row.stale ? <button className="text-red-500 underline" disabled={!!busy} onClick={() => void revoke(row)}>Retirar</button> : row.state === 'eligible' && !row.shippingNeedsConfirmation ? <button className="rounded-lg bg-blue-600 text-white px-3 py-2 font-semibold" disabled={!!busy} onClick={() => void verify(row)}>Conferir</button> : null}</div></td></tr>)}</tbody></table>{!visible.length && <p className="p-4 opacity-70">Sem encomendas novas de 2027 neste filtro.</p>}</div>
        <p className="text-xs opacity-70">Uma alteração na venda invalida a conferência. Não existe comissão sem um afiliado Mestre ativo e elegível à data da compra. A atribuição depende da ativação confirmada no servidor e da validação da venda.</p>
      </section>
    </>}
  </div>;
}
